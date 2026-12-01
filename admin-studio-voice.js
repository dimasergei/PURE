(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  modules.voice = ctx => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const speech = window.speechSynthesis;
    const preferenceKey = 'pure-studio-read-aloud';
    const preference = () => { try { return localStorage.getItem(preferenceKey) === 'true'; } catch { return false; } };
    let recognition = null, sequence = 0, readReplies = preference(), speaking = false, conversation = null, dictationReset = null, readButton = null, captureTimer = null, playbackTimer = null;
    let speechPrimed = false;
    const notify = () => { if (readButton?.isConnected) { readButton.textContent = speaking ? 'Stop reading' : 'Read latest reply'; readButton.disabled = !speaking && !ctx.latestReply(); readButton.setAttribute('aria-pressed', String(speaking)); } ctx.onState?.({ listening: Boolean(recognition), speaking, readReplies, conversation: Boolean(conversation?.active), phase: conversation?.phase || 'idle' }); };
    const supported = () => ({ capture: typeof Recognition === 'function', readback: Boolean(speech && window.SpeechSynthesisUtterance) });
    function stopListening() {
      clearTimeout(captureTimer); captureTimer = null;
      if (recognition) {
        const current = recognition; recognition = null;
        current.onstart = current.onresult = current.onerror = current.onend = current.onspeechstart = current.onspeechend = current.onsoundstart = current.onsoundend = null;
        try { current.abort(); } catch {}
      }
      dictationReset?.(); dictationReset = null;
    }
    function stopPlayback(invalidate = true) {
      if (invalidate) sequence++; clearTimeout(playbackTimer); playbackTimer = null;
      try { speech?.cancel(); } catch {} speaking = false;
    }
    function stop() {
      if (conversation) {
        conversation.active = false; clearTimeout(conversation.retryTimer);
        conversation.paint('paused', 'Voice has ended.'); conversation = null;
      }
      stopListening(); stopPlayback(); notify();
    }
    function reset() { stop(); readReplies = preference(); notify(); }
    function speak(text, done) {
      if (!supported().readback || !ctx.allowed() || !text) { done?.(false); return; }
      stopListening(); stopPlayback();
      const ticket = sequence, epoch = ctx.epoch();
      const clean = String(text).replace(/```[\s\S]*?```/g, ' Code is available in the conversation. ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*\|?\s*:?-{3,}[^\n]*$/gm, '').replace(/\|/g, ', ').replace(/[#*_`>]/g, '').trim();
      if (!clean) { speaking = false; notify(); done?.(false); return; }
      // Short utterances keep WebKit playback reliable without truncating a reply.
      const chunks = []; let remaining = clean;
      while (remaining.length > 600) {
        const section = remaining.slice(0, 600), sentence = Math.max(section.lastIndexOf('. '), section.lastIndexOf('? '), section.lastIndexOf('! '), section.lastIndexOf('\n'));
        const boundary = sentence > 200 ? sentence + 1 : section.lastIndexOf(' ');
        const end = boundary > 0 ? boundary : 600;
        chunks.push(remaining.slice(0, end).trim()); remaining = remaining.slice(end).trim();
      }
      if (remaining) chunks.push(remaining);
      let finished = false, index = 0;
      const current = () => !finished && ticket === sequence && ctx.alive(epoch) && ctx.allowed();
      const finish = ok => {
        if (!current()) return;
        finished = true; clearTimeout(playbackTimer); playbackTimer = null;
        if (!ok) { try { speech.cancel(); } catch {} }
        speaking = false; notify(); done?.(ok);
      };
      const next = () => {
        if (!current()) return;
        if (index === chunks.length) { finish(true); return; }
        const utterance = new window.SpeechSynthesisUtterance(chunks[index++]);
        utterance.lang = navigator.language || 'en-US';
        let ended = false;
        utterance.onstart = () => { if (!current() || ended) return; clearTimeout(playbackTimer); playbackTimer = setTimeout(() => finish(false), Math.max(30000, utterance.text.length * 180)); };
        utterance.onend = () => { if (!current() || ended) return; ended = true; clearTimeout(playbackTimer); playbackTimer = null; next(); };
        utterance.onerror = () => { if (!current() || ended) return; ended = true; finish(false); };
        playbackTimer = setTimeout(() => finish(false), 12000);
        try { speech.speak(utterance); } catch { finish(false); }
      };
      speaking = true; notify(); next();
    }
    function open(trigger) {
      stop();
      const epoch = ctx.epoch(), content = ctx.openDialog('Dictation', trigger), features = supported();
      content.append(ctx.node('p', 'st-dialog-description', 'Speak a message, then review and edit it before sending.'));
      if (features.readback) {
        const label = ctx.node('label', 'st-toggle-row'), input = ctx.node('input'); input.type = 'checkbox'; input.checked = readReplies;
        label.append(input, ctx.node('span', null, 'Read completed replies aloud'));
        input.onchange = () => { readReplies = input.checked; try { localStorage.setItem(preferenceKey, String(readReplies)); } catch {} if (!readReplies) stopPlayback(!recognition); notify(); };
        content.append(label);
        readButton = ctx.button('Read latest reply', 'st-button', () => { if (speaking) { stopPlayback(); notify(); } else speak(ctx.latestReply()); }); readButton.disabled = !ctx.latestReply(); readButton.setAttribute('aria-pressed', 'false'); content.append(readButton);
      }
      if (!features.capture) {
        content.append(ctx.node('p', 'st-notice', 'Speech capture is unavailable in this browser. Type a message or use your device keyboard’s dictation.'));
        ctx.setDialogCleanup(stop); return;
      }
      const transcriptLabel = ctx.node('label', 'st-field', 'Transcript'), transcript = ctx.node('textarea'); transcript.rows = 5; transcript.maxLength = 16000; transcript.placeholder = 'Your words appear here. You can edit them before sending.'; transcriptLabel.append(transcript);
      const status = ctx.node('p', 'st-muted', 'Microphone is off.'); status.setAttribute('role', 'status');
      const actions = ctx.node('div', 'st-dialog-actions');
      const capture = ctx.button('Start listening', 'st-button'), use = ctx.button('Use transcript', 'st-button st-primary'); use.disabled = true;
      transcript.oninput = () => { use.disabled = !transcript.value.trim(); };
      use.onclick = () => { const value = transcript.value.trim(); if (!value || !ctx.alive(epoch)) return; stop(); ctx.onTranscript(value); ctx.closeDialog(); };
      capture.onclick = () => {
        if (recognition) { capture.disabled = true; status.textContent = 'Finishing dictation…'; try { recognition.stop(); } catch { stop(); } return; }
        stopPlayback();
        let current; try { current = new Recognition(); } catch { status.textContent = 'Speech capture could not start. Check your microphone and browser permissions.'; notify(); return; }
        recognition = current; const ticket = ++sequence;
        current.lang = navigator.language || 'en-US'; current.interimResults = true; current.continuous = false;
        const original = transcript.value.trim(), results = new Map();
        const active = () => recognition === current && ticket === sequence && ctx.alive(epoch);
        dictationReset = () => { capture.disabled = false; capture.textContent = 'Start listening'; status.textContent = 'Microphone is off. Review your transcript.'; };
        capture.textContent = 'Stop listening'; status.textContent = 'Listening…'; notify();
        current.onresult = event => {
          if (!active()) return;
          for (let i = event.resultIndex; i < event.results.length; i++) results.set(i, event.results[i][0]?.transcript || '');
          for (const index of results.keys()) if (index >= event.results.length) results.delete(index);
          transcript.value = [original, ...[...results].sort((a, b) => a[0] - b[0]).map(item => item[1].trim())].filter(Boolean).join(' ').slice(0, 16000); use.disabled = !transcript.value.trim();
        };
        current.onerror = event => { if (!active()) return; status.textContent = ({ 'not-allowed': 'Microphone permission was denied. Allow it in browser settings, then try again.', 'service-not-allowed': 'This browser’s speech service is unavailable.', 'audio-capture': 'No microphone is available.', 'no-speech': 'No speech was detected. Try again.', network: 'The browser’s speech service could not connect.' })[event.error] || 'Speech capture stopped. You can edit or type your message.'; };
        current.onend = () => { if (!active()) return; recognition = null; dictationReset = null; capture.disabled = false; capture.textContent = 'Start listening'; if (['Listening…', 'Finishing dictation…'].includes(status.textContent)) status.textContent = 'Microphone is off. Review your transcript.'; notify(); };
        try { current.start(); } catch { recognition = null; dictationReset = null; capture.disabled = false; capture.textContent = 'Start listening'; status.textContent = 'Speech capture could not start. Check your microphone and browser permissions.'; notify(); }
      };
      actions.append(capture, use); content.append(transcriptLabel, status, actions); ctx.setDialogCleanup(stop);
    }
    function openConversation(trigger) {
      stop();
      const content = ctx.openDialog('Voice', trigger), features = supported(), epoch = ctx.epoch();
      const screen = ctx.node('section', 'st-voice-screen'), orb = ctx.button('', 'st-voice-orb');
      orb.dataset.state = 'idle'; orb.setAttribute('aria-label', 'Voice bubble');
      for (let i = 0; i < 5; i++) { const layer = ctx.node('span'); layer.setAttribute('aria-hidden', 'true'); orb.append(layer); }
      const status = ctx.node('p', 'st-voice-caption', 'Ready when you are.'), hint = ctx.node('p', 'st-voice-hint', 'Speak naturally. Studio listens after each reply.'), transcript = ctx.node('p', 'st-voice-transcript');
      status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); transcript.setAttribute('aria-label', 'Your spoken message');
      const actions = ctx.node('div', 'st-voice-actions'), toggle = ctx.button('', 'st-voice-control'), end = ctx.button('', 'st-voice-control st-voice-end', () => ctx.closeDialog());
      function controlIcon(target, path) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.8'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); shape.setAttribute('d', path); svg.append(shape); target.replaceChildren(svg);
      }
      const mic = 'M12 16a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v8a3 3 0 0 0 3 3Zm-7-5v2a7 7 0 0 0 14 0v-2M12 20v3M9 23h6';
      controlIcon(toggle, mic); controlIcon(end, 'M6 6l12 12M6 18 18 6'); end.setAttribute('aria-label', 'End conversation'); end.title = 'End conversation';
      actions.append(toggle, end); screen.append(orb, status, hint, transcript, actions); content.append(screen);
      const value = { active: false, awaiting: false, phase: 'idle', epoch, retryTimer: null, idleCount: 0, failures: 0, turn: null };
      conversation = value;
      const alive = () => conversation === value && ctx.alive(epoch) && ctx.allowed();
      const canSend = () => typeof ctx.sendVoice === 'function' && ctx.canSendVoice?.() !== false;
      const blocked = () => ctx.voiceBlockReason?.() || 'Finish the current task or clear your message draft before starting voice.';
      value.paint = (phase, text) => {
        if (!alive()) return;
        value.phase = phase; orb.dataset.state = phase; status.textContent = text;
        orb.disabled = phase !== 'speaking'; orb.setAttribute('aria-label', phase === 'speaking' ? 'Interrupt reply and listen' : 'Voice bubble');
        hint.textContent = phase === 'speaking' ? 'Tap the bubble to interrupt.' : phase === 'paused' ? 'Tap the microphone to resume.' : 'Speak naturally. Studio listens after each reply.';
        const label = value.active ? 'Mute microphone' : 'Resume voice'; toggle.setAttribute('aria-label', label); toggle.title = label;
        toggle.setAttribute('aria-pressed', String(!value.active)); toggle.classList.toggle('is-muted', !value.active); notify();
      };
      value.pause = text => {
        if (!alive()) return;
        value.active = false; clearTimeout(value.retryTimer); value.retryTimer = null;
        // A pause may arrive between recognition ending and the send microtask.
        // Keep a real running turn, but discard a turn which never left the phone.
        if (value.turn && !value.turn.started) { value.turn = null; value.awaiting = false; }
        stopListening(); stopPlayback();
        value.paint('paused', text || 'Microphone off');
      };
      value.schedule = (delay, text = 'Listening…') => {
        if (!alive() || !value.active || value.awaiting) return;
        clearTimeout(value.retryTimer); value.paint('connecting', text);
        value.retryTimer = setTimeout(() => { value.retryTimer = null; if (alive() && value.active && !value.awaiting) value.listen(); }, delay);
      };
      const retry = message => {
        if (!alive() || !value.active) return;
        stopListening();
        if (++value.failures > 3) { value.pause(message || 'The microphone could not reconnect. Tap to try again.'); return; }
        value.schedule(Math.min(2000, 400 * 2 ** (value.failures - 1)), 'Reconnecting microphone…');
      };
      value.listen = () => {
        if (!alive() || !value.active || value.awaiting || recognition || speaking) return;
        clearTimeout(value.retryTimer); value.retryTimer = null;
        if (!canSend()) { value.pause(blocked()); return; }
        let capture;
        try { capture = new Recognition(); } catch { value.pause('Speech capture could not start. Check your microphone permission.'); return; }
        recognition = capture; const results = new Map(), preview = new Map(); let userSpeaking = false;
        capture.lang = navigator.language || 'en-US'; capture.interimResults = true; capture.continuous = false;
        const active = () => alive() && value.active && recognition === capture;
        const watchCapture = () => {
          clearTimeout(captureTimer);
          captureTimer = null;
          // Some WebKit versions start after playback but then emit no events.
          // Give speech and interim results time to finish; a microphone with no
          // response gets the same bounded retry policy as a failed connection.
          if (userSpeaking) return;
          captureTimer = setTimeout(() => {
            if (!active()) return;
            const finalized = [...results.values()].some(text => text.trim());
            const pending = [...preview.keys()].some(index => !results.has(index));
            if (finalized && !pending) { capture.onend?.(); try { capture.abort(); } catch {} }
            else retry('The microphone stopped responding. Tap the microphone to reconnect.');
          }, 30000);
        };
        value.paint('connecting', 'Connecting microphone…');
        capture.onstart = () => {
          if (!active()) return;
          watchCapture(); value.paint('listening', 'Listening');
        };
        capture.onspeechstart = () => {
          if (!active()) return;
          // A long spoken turn is not an idle microphone. Some engines emit no
          // interim result until speech ends, so do not time out active speech.
          userSpeaking = true; watchCapture();
        };
        capture.onspeechend = () => { if (active()) { userSpeaking = false; watchCapture(); } };
        capture.onsoundstart = capture.onsoundend = () => { if (active()) watchCapture(); };
        capture.onresult = event => {
          if (!active()) return;
          watchCapture(); value.idleCount = 0; value.failures = 0;
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i], text = result[0]?.transcript || '';
            preview.set(i, text); if (result.isFinal) results.set(i, text); else results.delete(i);
          }
          for (const map of [preview, results]) for (const index of map.keys()) if (index >= event.results.length) map.delete(index);
          transcript.textContent = [...preview].sort((a, b) => a[0] - b[0]).map(item => item[1]).join(' ').slice(0, 16000);
          if (value.phase !== 'listening') value.paint('listening', 'Listening');
        };
        capture.onerror = event => {
          if (!active()) return;
          if (event.error === 'no-speech') {
            value.failures = 0; stopListening(); value.schedule(Math.min(2000, 250 * ++value.idleCount)); return;
          }
          if (event.error === 'network' || event.error === 'aborted') { retry('The speech service could not reconnect. Tap the microphone to try again.'); return; }
          value.pause(({ 'not-allowed': 'Microphone permission was denied. Allow it in Settings, then resume voice.', 'service-not-allowed': window.PureNativeLifecycle ? 'Speech recognition is unavailable. Update the iPhone app and allow Speech Recognition in Settings.' : 'Speech recognition is unavailable in this browser. Check speech and microphone permissions, then resume voice.', 'audio-capture': 'No microphone is available. Check your device, then resume voice.' })[event.error] || 'Speech capture stopped. Tap the microphone to try again.');
        };
        capture.onend = () => {
          if (!active()) return;
          recognition = null; clearTimeout(captureTimer); captureTimer = null;
          capture.onstart = capture.onresult = capture.onerror = capture.onend = capture.onspeechstart = capture.onspeechend = capture.onsoundstart = capture.onsoundend = null;
          const text = [...results].sort((a, b) => a[0] - b[0]).map(item => item[1]).join(' ').trim().slice(0, 16000);
          if (!text) { value.failures = 0; value.schedule(Math.min(2000, 250 * ++value.idleCount)); return; }
          if (!canSend()) { value.pause(blocked()); return; }
          value.idleCount = 0; value.failures = 0;
          const turn = value.turn = { started: false }; value.awaiting = true; transcript.textContent = text; value.paint('thinking', 'Thinking');
          Promise.resolve().then(() => {
            if (!alive() || !value.active || value.turn !== turn) return;
            turn.started = true; return ctx.sendVoice(text);
          }).then(sent => {
            if (alive() && value.turn === turn && value.awaiting && sent === false) { value.awaiting = false; value.turn = null; value.pause('Your message could not be sent. Check the conversation, then resume voice.'); }
          }).catch(() => { if (alive() && value.turn === turn) { value.awaiting = false; value.turn = null; value.pause('Your message could not be completed. Check the conversation, then resume voice.'); } });
        };
        captureTimer = setTimeout(() => { if (active()) retry('The microphone did not start. Tap the microphone to try again.'); }, 8000);
        try { capture.start(); } catch { if (active()) retry('Speech capture could not start. Check microphone permission, then resume voice.'); }
      };
      const resume = () => {
        if (!alive()) return;
        value.active = true; value.idleCount = 0; value.failures = 0;
        // Safari unlocks later speech in speak(), not resume(). The installed
        // app already allows playback. Warm browsers silently in this gesture.
        if (!window.PureNativeLifecycle && !speechPrimed) {
          try { const warm = new window.SpeechSynthesisUtterance(''); warm.volume = 0; speech.speak(warm); speech.cancel(); speechPrimed = true; } catch {}
        }
        try { speech?.resume?.(); } catch {}
        if (value.awaiting) value.paint('thinking', 'Waiting for your reply'); else value.listen();
      };
      toggle.onclick = () => { if (!alive()) return; if (value.active) value.pause(); else resume(); };
      orb.onclick = () => {
        if (!alive() || !value.active || value.phase !== 'speaking') return;
        stopPlayback(); value.schedule(180, 'Listening…');
      };
      toggle.disabled = !features.capture || !features.readback;
      if (toggle.disabled) {
        orb.disabled = true; toggle.setAttribute('aria-label', 'Voice unavailable');
        status.textContent = !features.capture ? 'Voice conversation is unavailable in this browser. Use keyboard dictation in the message box.' : 'Spoken playback is unavailable in this browser. Dictation is still available from the microphone button.';
        hint.textContent = '';
      }
      ctx.setDialogCleanup(stop); notify();
      // This function is called by the visible voice button. Start during that
      // gesture so iPhone microphone permission can open without a second tap.
      if (!toggle.disabled) resume();
    }
    function completed(text) {
      const value = conversation;
      if (!value || !value.awaiting) { if (!value && readReplies) speak(text); return; }
      if (!ctx.alive(value.epoch) || !ctx.allowed()) return;
      value.awaiting = false; value.turn = null;
      if (!value.active) { value.paint('paused', 'Your reply is ready in the conversation. Resume voice when you are ready.'); return; }
      value.paint('speaking', 'Speaking');
      speak(text, ok => {
        if (conversation !== value || !value.active) return;
        if (ok) value.schedule(180); else value.pause('Audio could not play. Your reply is available in the conversation.');
      });
    }
    function settle(result = {}) {
      if (!conversation || !['waiting', 'failed', 'cancelled', 'stopped'].includes(result.status)) return;
      conversation.awaiting = false; conversation.turn = null;
      conversation.pause(result.message || (result.status === 'waiting' ? 'Your task is paused. Review its status in the conversation before resuming voice.' : 'The task stopped. Review the conversation before resuming voice.'));
    }
    return { supported, open, openConversation, speak, stop, reset, completed, settle };
  };
})();
