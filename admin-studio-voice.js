(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  modules.voice = ctx => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const speech = window.speechSynthesis;
    let recognition = null, sequence = 0, readReplies = false, speaking = false;
    const supported = () => ({ capture: typeof Recognition === 'function', readback: Boolean(speech && window.SpeechSynthesisUtterance) });
    function stop() {
      sequence++;
      if (recognition) { const current = recognition; recognition = null; current.onresult = current.onerror = current.onend = null; try { current.abort(); } catch {} }
      if (speech) speech.cancel(); speaking = false; ctx.onState?.({ listening: false, speaking: false, readReplies });
    }
    function reset() { readReplies = false; stop(); }
    function speak(text) {
      if (!supported().readback || !ctx.allowed() || !text) return;
      if (recognition) stop();
      speech.cancel();
      const ticket = ++sequence, epoch = ctx.epoch();
      const clean = String(text).replace(/```[\s\S]*?```/g, ' Code is available in the conversation. ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_`>|]/g, '').trim().slice(0, 24000);
      const utterance = new window.SpeechSynthesisUtterance(clean);
      utterance.lang = navigator.language || 'en-US';
      const finish = () => { if (ticket !== sequence || !ctx.alive(epoch)) return; speaking = false; ctx.onState?.({ listening: false, speaking: false, readReplies }); };
      utterance.onend = finish; utterance.onerror = finish;
      speaking = true; ctx.onState?.({ listening: false, speaking: true, readReplies }); speech.speak(utterance);
    }
    function open(trigger) {
      stop();
      const epoch = ctx.epoch(), content = ctx.openDialog('Voice', trigger), features = supported();
      content.append(ctx.node('p', 'st-dialog-description', 'Use your browser’s speech service to dictate a message and read replies aloud. Availability and microphone permission depend on your browser; this is not a realtime audio model.'));
      if (features.readback) {
        const label = ctx.node('label', 'st-toggle-row'), input = ctx.node('input'); input.type = 'checkbox'; input.checked = readReplies;
        label.append(input, ctx.node('span', null, 'Read completed replies aloud'));
        input.onchange = () => { readReplies = input.checked; if (!readReplies) { speech.cancel(); speaking = false; } ctx.onState?.({ listening: false, speaking, readReplies }); };
        content.append(label);
      }
      if (!features.capture) {
        content.append(ctx.node('p', 'st-notice', 'Speech capture is unavailable in this browser. Type a message or use your device keyboard’s dictation.'));
        if (features.readback) content.append(ctx.button('Read latest reply', 'st-button', () => speak(ctx.latestReply())));
        ctx.setDialogCleanup(stop); return;
      }
      const transcriptLabel = ctx.node('label', 'st-field', 'Transcript'), transcript = ctx.node('textarea'); transcript.rows = 5; transcript.maxLength = 16000; transcript.placeholder = 'Your words appear here. You can edit them before sending.'; transcriptLabel.append(transcript);
      const status = ctx.node('p', 'st-muted', 'Microphone is off.'); status.setAttribute('role', 'status');
      const actions = ctx.node('div', 'st-dialog-actions');
      const capture = ctx.button('Start listening', 'st-button'), use = ctx.button('Use transcript', 'st-button st-primary'); use.disabled = true;
      transcript.oninput = () => { use.disabled = !transcript.value.trim(); };
      use.onclick = () => { const value = transcript.value.trim(); if (!value || !ctx.alive(epoch)) return; stop(); ctx.onTranscript(value); ctx.closeDialog(); };
      capture.onclick = () => {
        if (recognition) { try { recognition.stop(); } catch {} return; }
        speech?.cancel(); const current = new Recognition(); recognition = current; const ticket = ++sequence;
        current.lang = navigator.language || 'en-US'; current.interimResults = true; current.continuous = false;
        let original = transcript.value.trim(), final = '';
        const active = () => recognition === current && ticket === sequence && ctx.alive(epoch);
        capture.textContent = 'Stop listening'; status.textContent = 'Listening…'; ctx.onState?.({ listening: true, speaking: false, readReplies });
        current.onresult = event => {
          if (!active()) return; let pending = '';
          for (let i = event.resultIndex; i < event.results.length; i++) { const text = event.results[i][0]?.transcript || ''; if (event.results[i].isFinal) final += text + ' '; else pending += text; }
          transcript.value = [original, final.trim(), pending.trim()].filter(Boolean).join(' ').slice(0, 16000); use.disabled = !transcript.value.trim();
        };
        current.onerror = event => { if (!active()) return; status.textContent = ({ 'not-allowed': 'Microphone permission was denied. Allow it in browser settings, then try again.', 'service-not-allowed': 'This browser’s speech service is unavailable.', 'audio-capture': 'No microphone is available.', 'no-speech': 'No speech was detected. Try again.', network: 'The browser’s speech service could not connect.' })[event.error] || 'Speech capture stopped. You can edit or type your message.'; };
        current.onend = () => { if (!active()) return; recognition = null; capture.textContent = 'Start listening'; if (status.textContent === 'Listening…') status.textContent = 'Microphone is off. Review your transcript.'; ctx.onState?.({ listening: false, speaking: false, readReplies }); };
        try { current.start(); } catch { recognition = null; capture.textContent = 'Start listening'; status.textContent = 'Speech capture could not start. Check your microphone and browser permissions.'; ctx.onState?.({ listening: false, speaking: false, readReplies }); }
      };
      actions.append(capture, use); content.append(transcriptLabel, status, actions); ctx.setDialogCleanup(stop);
    }
    return { supported, open, speak, stop, reset, completed: text => { if (readReplies) speak(text); } };
  };
})();
