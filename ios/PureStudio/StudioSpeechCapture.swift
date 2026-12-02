import Foundation
import AVFoundation
import Speech

// Capture continues while the recognizer finalizes a turn. The bounded queue
// carries speech at that boundary into the next request and stays in memory.
private final class StudioSpeechInput: @unchecked Sendable {
    private let queue = DispatchQueue(label: "com.getpurelabs.studio-speech-input", qos: .userInitiated)
    private let lock = NSLock()
    private var generation = 0
    private var retainedDuration: TimeInterval = 0
    private var overflowed = false
    private var onOverflow: (@Sendable () -> Void)?
    // Only the serial queue touches the request and retained PCM buffers.
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var buffered: [AVAudioPCMBuffer] = []
    private var buffering = false

    func setOverflowHandler(_ handler: @escaping @Sendable () -> Void) {
        lock.lock(); onOverflow = handler; lock.unlock()
    }
    private func ticket() -> Int { lock.lock(); defer { lock.unlock() }; return generation }
    func captureGeneration() -> Int { ticket() }
    private func current(_ ticket: Int) -> Bool { lock.lock(); defer { lock.unlock() }; return ticket == generation }
    private func release(_ buffer: AVAudioPCMBuffer, ticket: Int) {
        lock.lock(); defer { lock.unlock() }
        if ticket == generation { retainedDuration = max(0, retainedDuration - Double(buffer.frameLength) / buffer.format.sampleRate) }
    }
    func replace(_ next: SFSpeechAudioBufferRecognitionRequest?, bufferWhileWaiting: Bool = false) {
        let ticket = ticket()
        queue.async { [self] in
            guard current(ticket) else { return }
            request = next; buffering = bufferWhileWaiting
            if let next {
                for buffer in buffered { next.append(buffer); release(buffer, ticket: ticket) }
                buffered.removeAll()
            } else if !bufferWhileWaiting {
                for buffer in buffered { release(buffer, ticket: ticket) }
                buffered.removeAll()
            }
        }
    }
    func finish(_ request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?, bufferWhileWaiting: Bool) {
        // Queue the boundary after all earlier PCM, before any later PCM.
        // endAudio never races an append to the same recognition request.
        replace(nil, bufferWhileWaiting: bufferWhileWaiting)
        queue.async { request?.endAudio(); task?.finish() }
    }
    func cancel(_ task: SFSpeechRecognitionTask?, request: SFSpeechAudioBufferRecognitionRequest? = nil) {
        queue.async { request?.endAudio(); task?.cancel() }
    }
    func reset() {
        lock.lock(); generation += 1; retainedDuration = 0; overflowed = false; onOverflow = nil; lock.unlock()
        queue.async { [self] in request = nil; buffering = false; buffered.removeAll() }
    }
    func append(_ buffer: AVAudioPCMBuffer, generation ticket: Int) {
        guard buffer.frameLength > 0, buffer.format.sampleRate > 0,
              let copy = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength),
              let source = buffer.floatChannelData, let destination = copy.floatChannelData else { return }
        copy.frameLength = buffer.frameLength
        for channel in 0..<Int(buffer.format.channelCount) {
            destination[channel].update(from: source[channel], count: Int(buffer.frameLength))
        }
        // The tap holds a lock only for a few scalar fields, never while the
        // recognizer consumes or replays PCM. Every accepted buffer is ordered.
        lock.lock()
        guard ticket == generation, !overflowed else { lock.unlock(); return }
        let duration = Double(copy.frameLength) / copy.format.sampleRate
        if retainedDuration + duration > 5 {
            overflowed = true; let failure = onOverflow; lock.unlock(); failure?(); return
        }
        retainedDuration += duration; lock.unlock()
        queue.async { [self] in
            guard current(ticket) else { return }
            if let request { request.append(copy); release(copy, ticket: ticket) }
            else if buffering { buffered.append(copy) }
            else { release(copy, ticket: ticket) }
        }
    }
}

@MainActor final class StudioSpeechCapture {
    var onEvent: (([String: Any]) -> Void)?
    var onPlaybackEvent: (([String: Any]) -> Void)?
    private var generation = 0
    private var recognitionGeneration = 0
    private var identifier: String?
    private var continuous = false
    private var stopping = false
    private var utterance = 0
    private var engine: AVAudioEngine?
    private var tapInstalled = false
    private var player: AVAudioPlayerNode?
    private var playbackID: String?
    private var playbackGeneration = 0
    private var recognizer: SFSpeechRecognizer?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private let input = StudioSpeechInput()
    private var silenceDeadline: DispatchWorkItem?
    private var finishDeadline: DispatchWorkItem?
    private var noSpeechDeadline: DispatchWorkItem?
    private var rolloverDeadline: DispatchWorkItem?
    private var lastSound = Date.distantPast
    private var lastMeter = Date.distantPast
    private var noiseFloor: Float = 0.003
    private var recognitionStarted = Date.distantPast
    private var recognitionFailures = 0
    private var lastText = ""
    private var prefixText = ""
    private var speaking = false
    private var finishing = false
    private var rollingOver = false
    private var ownsAudioSession = false
    private var audioObservers: [NSObjectProtocol] = []

    func start(id: String, language: String, continuous: Bool = false) {
        invalidate(); identifier = id; self.continuous = continuous
        let ticket = generation
        emit("permission")
        SFSpeechRecognizer.requestAuthorization { @Sendable [weak self] permission in
            let authorized = permission == .authorized
            Task { @MainActor [weak self] in
                guard let self, self.generation == ticket, self.identifier == id else { return }
                guard authorized else { self.fail("not-allowed"); return }
                AVAudioApplication.requestRecordPermission { @Sendable [weak self] allowed in
                    Task { @MainActor [weak self] in
                        guard let self, self.generation == ticket, self.identifier == id else { return }
                        guard allowed else { self.fail("not-allowed"); return }
                        self.begin(language: language, ticket: ticket)
                    }
                }
            }
        }
    }
    private func begin(language: String, ticket: Int) {
        guard generation == ticket, identifier != nil, !finishing else { return }
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)), recognizer.isAvailable else { fail("service-not-allowed"); return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
            ownsAudioSession = true; try session.setActive(true)
            let engine = AVAudioEngine(), player = AVAudioPlayerNode()
            self.engine = engine; self.player = player; self.recognizer = recognizer
            input.setOverflowHandler { @Sendable [weak self] in
                Task { @MainActor [weak self] in
                    guard let self, self.generation == ticket, self.identifier != nil else { return }
                    self.fail("audio-capture")
                }
            }
            // VoiceChat mode alone does not enable echo cancellation. Microphone
            // and reply audio both use the same Voice Processing I/O engine.
            try engine.inputNode.setVoiceProcessingEnabled(true)
            guard engine.inputNode.isVoiceProcessingEnabled,
                  let playbackFormat = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1) else { fail("audio-capture"); return }
            engine.attach(player); engine.connect(player, to: engine.mainMixerNode, format: playbackFormat)
            let node = engine.inputNode, format = node.outputFormat(forBus: 0), input = self.input
            let inputGeneration = input.captureGeneration()
            guard format.channelCount > 0, format.sampleRate > 0 else { fail("audio-capture"); return }
            beginRecognition(ticket: ticket)
            node.installTap(onBus: 0, bufferSize: 1024, format: format) { @Sendable [weak self] buffer, _ in
                input.append(buffer, generation: inputGeneration)
                guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
                var energy: Float = 0
                for index in 0..<Int(buffer.frameLength) { energy += samples[index] * samples[index] }
                let rms = sqrt(energy / Float(buffer.frameLength))
                let level = max(0, min(1, (20 * log10(max(rms, 0.00001)) + 55) / 40))
                Task { @MainActor [weak self] in
                    guard let self, self.generation == ticket, self.identifier != nil else { return }
                    let now = Date(), threshold = max(0.012, self.noiseFloor * 3.5)
                    if rms > threshold {
                        self.lastSound = now
                    } else {
                        if !self.speaking { self.noiseFloor = min(0.015, self.noiseFloor * 0.98 + rms * 0.02) }
                    }
                    if now.timeIntervalSince(self.lastMeter) >= 0.05 {
                        self.lastMeter = now; self.emit("level", values: ["level": Double(level)])
                    }
                }
            }
            tapInstalled = true
            engine.prepare(); try engine.start(); watchAudio(engine: engine, ticket: ticket)
            emit("start", values: ["continuous": continuous, "echoCancellation": true])
        } catch { fail("audio-capture") }
    }
    private func beginRecognition(ticket: Int, continuingText: Bool = false) {
        guard generation == ticket, identifier != nil, let recognizer else { return }
        recognitionGeneration += 1; let segment = recognitionGeneration
        silenceDeadline?.cancel(); finishDeadline?.cancel(); noSpeechDeadline?.cancel(); rolloverDeadline?.cancel()
        input.cancel(task); task = nil
        finishing = false; rollingOver = false
        if !continuingText {
            if speaking { speaking = false; emit("speechend") }
            lastText = ""; prefixText = ""
        }
        recognitionStarted = Date()
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true; request.taskHint = .dictation; request.addsPunctuation = true
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }
        self.request = request
        task = recognizer.recognitionTask(with: request) { @Sendable [weak self] result, error in
            let text = result?.bestTranscription.formattedString
            let isFinal = result?.isFinal == true, failed = error != nil
            Task { @MainActor [weak self] in
                guard let self, self.generation == ticket, self.recognitionGeneration == segment, self.identifier != nil else { return }
                // An error wins even if the SDK also supplies a final result.
                // Neither a partial nor a previously finalized prefix proves
                // that all newer audio was successfully recognized.
                if failed { self.recognitionFailed(ticket: ticket); return }
                if let text {
                    let combined = [self.prefixText, text].filter { !$0.isEmpty }.joined(separator: " ")
                    guard combined.count <= 16000 else { self.fail("too-long"); return }
                    // A controlled segment boundary is never an executable
                    // user turn, even if the person pauses during finalization.
                    let rollover = isFinal && self.continuous && !self.stopping &&
                        (self.rollingOver || !self.finishing && Date().timeIntervalSince(self.lastSound) < 0.9)
                    if !combined.isEmpty {
                        self.recognitionFailures = 0
                        if !self.speaking && !self.finishing { self.speaking = true; self.emit("speechstart") }
                        self.lastText = combined
                        self.emit("result", values: ["text": combined, "final": isFinal && !rollover, "utterance": self.utterance])
                        if !isFinal && !self.finishing { self.armSilence(ticket: ticket, segment: segment) }
                    }
                    if rollover {
                        self.prefixText = combined; self.input.replace(nil, bufferWhileWaiting: true)
                        self.beginRecognition(ticket: ticket, continuingText: true); return
                    }
                    if isFinal { self.completeUtterance(ticket: ticket); return }
                }
            }
        }
        input.replace(request)
        if continuingText && !prefixText.isEmpty { armSilence(ticket: ticket, segment: segment) }
        if continuous {
            // Finish before the documented one-minute service limit. Even a
            // full five-second replay leaves ten seconds of headroom. Buffer
            // new PCM first, and keep this segment in the same spoken turn.
            let deadline = DispatchWorkItem { [weak self] in
                guard let self, self.generation == ticket, self.recognitionGeneration == segment,
                      self.identifier != nil, !self.finishing, !self.stopping else { return }
                self.endInput(rollover: true)
            }
            rolloverDeadline = deadline
            DispatchQueue.main.asyncAfter(deadline: .now() + 45, execute: deadline)
            return
        }
        let deadline = DispatchWorkItem { [weak self] in
            guard let self, self.generation == ticket, self.recognitionGeneration == segment, self.lastText.isEmpty else { return }
            self.fail("no-speech")
        }
        noSpeechDeadline = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 20, execute: deadline)
    }
    private func recognitionFailed(ticket: Int) {
        rolloverDeadline?.cancel()
        if continuous && !stopping && lastText.isEmpty {
            if Date().timeIntervalSince(recognitionStarted) >= 15 { recognitionFailures = 0 }
            recognitionFailures += 1
            if recognitionFailures <= 3 {
                // Fence the failed task before waiting to retry; a late result
                // from it must not turn the failed audio into a command.
                recognitionGeneration += 1; let retrySegment = recognitionGeneration
                input.replace(nil, bufferWhileWaiting: true)
                input.cancel(task, request: request); task = nil; request = nil
                let retry = DispatchWorkItem { [weak self] in
                    guard let self, self.generation == ticket, self.recognitionGeneration == retrySegment, self.identifier != nil else { return }
                    self.beginRecognition(ticket: ticket)
                }
                noSpeechDeadline?.cancel(); noSpeechDeadline = retry
                DispatchQueue.main.asyncAfter(deadline: .now() + Double(recognitionFailures) * 0.4, execute: retry)
                return
            }
        }
        fail(lastText.isEmpty && !continuous ? "no-speech" : "network")
    }
    private func completeUtterance(ticket: Int) {
        if speaking { speaking = false; emit("speechend") }
        if continuous && !stopping {
            utterance += 1
            // A provider can finalize without endInput. Begin buffering on
            // either path, preserving anything already captured at the boundary.
            input.replace(nil, bufferWhileWaiting: true)
            beginRecognition(ticket: ticket)
        } else { finish() }
    }
    private func watchAudio(engine: AVAudioEngine, ticket: Int) {
        let center = NotificationCenter.default
        audioObservers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { @Sendable [weak self] notification in
            guard let type = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  type == AVAudioSession.InterruptionType.began.rawValue else { return }
            Task { @MainActor [weak self] in
                guard let self, self.generation == ticket, self.identifier != nil else { return }
                self.fail("interrupted")
            }
        })
        audioObservers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil) { @Sendable [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, self.generation == ticket, self.identifier != nil else { return }
                self.fail("interrupted")
            }
        })
    }
    private func armSilence(ticket: Int, segment: Int) {
        silenceDeadline?.cancel()
        let deadline = DispatchWorkItem { [weak self] in
            guard let self, self.generation == ticket, self.recognitionGeneration == segment, self.identifier != nil, !self.finishing else { return }
            if Date().timeIntervalSince(self.lastSound) < 0.9 { self.armSilence(ticket: ticket, segment: segment); return }
            self.endInput()
        }
        silenceDeadline = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.1, execute: deadline)
    }
    func stop(id: String) {
        guard identifier == id else { return }
        stopping = true
        if finishing {
            input.replace(nil); stopEngine()
            // This final result covers only the earlier segment. An explicit
            // stop discards queued continuation audio, so it cannot execute it.
            if rollingOver { finish() }
        } else { endInput() }
    }
    func abort(id: String) { guard identifier == id else { return }; invalidate() }
    private func endInput(rollover: Bool = false) {
        guard identifier != nil, !finishing else { return }
        if task == nil && request == nil { finish(); return }
        finishing = true; rollingOver = rollover && continuous && !stopping
        silenceDeadline?.cancel(); noSpeechDeadline?.cancel(); rolloverDeadline?.cancel()
        input.finish(request, task: task, bufferWhileWaiting: continuous && !stopping)
        if !continuous || stopping { stopEngine() }
        if speaking && !rollingOver { speaking = false; emit("speechend") }
        let ticket = generation, segment = recognitionGeneration
        let deadline = DispatchWorkItem { [weak self] in
            guard let self, self.generation == ticket, self.recognitionGeneration == segment, self.identifier != nil else { return }
            // Never execute an interim transcript when final recognition fails.
            self.fail(self.lastText.isEmpty ? "no-speech" : "network")
        }
        finishDeadline = deadline
        DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: deadline)
    }
    func play(id: String, base64: String) {
        guard continuous, !stopping, identifier != nil, let engine, engine.isRunning, let player,
              base64.utf8.count <= 3_840_060, let bytes = Data(base64Encoded: base64),
              let buffer = Self.pcmBuffer(bytes) else {
            onPlaybackEvent?(["id": id, "type": "error", "error": "audio-unavailable"]); return
        }
        cancelPlayback(); playbackID = id
        let ticket = generation, playbackTicket = playbackGeneration
        player.scheduleBuffer(buffer, completionCallbackType: .dataPlayedBack) { @Sendable [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self, self.generation == ticket, self.playbackGeneration == playbackTicket, self.playbackID == id else { return }
                self.playbackID = nil; self.onPlaybackEvent?(["id": id, "type": "ended"])
            }
        }
        player.play(); onPlaybackEvent?(["id": id, "type": "playing"])
    }
    func cancelPlayback(id: String? = nil) {
        if let id, id != playbackID { return }
        playbackGeneration += 1; playbackID = nil; player?.stop()
    }
    private static func pcmBuffer(_ data: Data) -> AVAudioPCMBuffer? {
        // Only canonical 24 kHz mono PCM WAV from Studio's authenticated endpoint.
        // This bridge never loads a URL, file path, or arbitrary audio codec.
        guard data.count > 44, data.count <= 2_880_044, data.count % 2 == 0 else { return nil }
        let bytes = [UInt8](data)
        func u16(_ offset: Int) -> Int { Int(bytes[offset]) | Int(bytes[offset + 1]) << 8 }
        func u32(_ offset: Int) -> Int { u16(offset) | u16(offset + 2) << 16 }
        func tag(_ offset: Int, _ value: String) -> Bool { Array(bytes[offset..<offset + 4]) == Array(value.utf8) }
        guard tag(0, "RIFF"), u32(4) == data.count - 8, tag(8, "WAVE"), tag(12, "fmt "),
              u32(16) == 16, u16(20) == 1, u16(22) == 1, u32(24) == 24000, u32(28) == 48000,
              u16(32) == 2, u16(34) == 16, tag(36, "data"), u32(40) == data.count - 44,
              let format = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1),
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount((data.count - 44) / 2)),
              let samples = buffer.floatChannelData?[0] else { return nil }
        buffer.frameLength = buffer.frameCapacity
        for index in 0..<Int(buffer.frameLength) { samples[index] = Float(Int16(bitPattern: UInt16(u16(44 + index * 2)))) / 32768 }
        return buffer
    }
    private func emit(_ type: String, values: [String: Any] = [:]) {
        guard let identifier else { return }
        var payload = values; payload["id"] = identifier; payload["type"] = type
        onEvent?(payload)
    }
    private func fail(_ error: String) { emit("error", values: ["error": error]); finish() }
    private func finish() {
        if speaking { speaking = false; emit("speechend") }
        emit("level", values: ["level": 0]); emit("end"); invalidate()
    }
    private func stopEngine() {
        cancelPlayback()
        if let engine {
            engine.stop()
            if tapInstalled { engine.inputNode.removeTap(onBus: 0) }
        }
        tapInstalled = false
        player = nil; engine = nil
    }
    func invalidate() {
        generation += 1; recognitionGeneration += 1; identifier = nil
        for observer in audioObservers { NotificationCenter.default.removeObserver(observer) }
        audioObservers.removeAll()
        silenceDeadline?.cancel(); finishDeadline?.cancel(); noSpeechDeadline?.cancel(); rolloverDeadline?.cancel()
        silenceDeadline = nil; finishDeadline = nil; noSpeechDeadline = nil; rolloverDeadline = nil
        input.reset(); stopEngine(); input.cancel(task, request: request)
        request = nil; task = nil; recognizer = nil
        lastText = ""; prefixText = ""; speaking = false; finishing = false; rollingOver = false; continuous = false; stopping = false; utterance = 0
        lastSound = .distantPast; lastMeter = .distantPast; noiseFloor = 0.003
        recognitionStarted = .distantPast; recognitionFailures = 0
        if ownsAudioSession {
            ownsAudioSession = false
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        }
    }
}
