(() => {
  'use strict';
  const modules = window.PureStudioModules = window.PureStudioModules || {};
  modules.voice = ctx => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const speech = window.speechSynthesis;
    const preferenceKey = 'pure-studio-read-aloud';
    const preference = () => { try { return localStorage.getItem(preferenceKey) === 'true'; } catch { return false; } };
    let recognition = null, sequence = 0, readReplies = preference(), speaking = false, conversation = null, dictationReset = null, readButton = null;
    const notify = () => { if (readButton?.isConnected) { readButton.textContent = speaking ? 'Stop reading' : 'Read latest reply'; readButton.disabled = !speaking && !ctx.latestReply(); readButton.setAttribute('aria-pressed', String(speaking)); } ctx.onState?.({ listening: Boolean(recognition), speaking, readReplies, conversation: Boolean(conversation?.active), phase: conversation?.phase || 'idle' }); };
    const supported = () => ({ capture: typeof Recognition === 'function', readback: Boolean(speech && window.SpeechSynthesisUtterance) });
    function stop() {
      if (conversation) { conversation.active = false; conversation.paint('paused', 'Voice has ended.'); conversation = null; }
      sequence++;
      if (recognition) { const current = recognition; recognition = null; current.onresult = current.onerror = current.onend = null; try { current.abort(); } catch {} }
      dictationReset?.(); dictationReset = null;
      if (speech) speech.cancel(); speaking = false; notify();
    }
    function reset() { stop(); readReplies = preference(); notify(); }
    function speak(text, done) {
      if (!supported().readback || !ctx.allowed() || !text) { done?.(false); return; }
      if (recognition) stop();
      speech.cancel();
      const ticket = ++sequence, epoch = ctx.epoch();
      const clean = String(text).replace(/```[\s\S]*?```/g, ' Code is available in the conversation. ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_`>|]/g, '').trim().slice(0, 24000);
      if (!clean) { speaking = false; notify(); done?.(false); return; }
      const utterance = new window.SpeechSynthesisUtterance(clean);
      utterance.lang = navigator.language || 'en-US';
      let finished = false;
      const finish = ok => { if (finished || ticket !== sequence || !ctx.alive(epoch) || !ctx.allowed()) return; finished = true; speaking = false; notify(); done?.(ok); };
      utterance.onend = () => finish(true); utterance.onerror = () => finish(false);
      speaking = true; notify(); try { speech.speak(utterance); } catch { finish(false); }
    }
    function open(trigger) {
      stop();
      const epoch = ctx.epoch(), content = ctx.openDialog('Dictation', trigger), features = supported();
      content.append(ctx.node('p', 'st-dialog-description', 'Speak a message, then review and edit it before sending.'));
      if (features.readback) {
        const label = ctx.node('label', 'st-toggle-row'), input = ctx.node('input'); input.type = 'checkbox'; input.checked = readReplies;
        label.append(input, ctx.node('span', null, 'Read completed replies aloud'));
        input.onchange = () => { readReplies = input.checked; try { localStorage.setItem(preferenceKey, String(readReplies)); } catch {} if (!readReplies) { if (!recognition) sequence++; speech.cancel(); speaking = false; } notify(); };
        content.append(label);
        readButton = ctx.button('Read latest reply', 'st-button', () => { if (speaking) { sequence++; speech.cancel(); speaking = false; notify(); } else speak(ctx.latestReply()); }); readButton.disabled = !ctx.latestReply(); readButton.setAttribute('aria-pressed', 'false'); content.append(readButton);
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
        speech?.cancel(); speaking = false;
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
      const content = ctx.openDialog('Voice conversation', trigger), features = supported(), epoch = ctx.epoch();
      const screen = ctx.node('section', 'st-voice-screen'), orb = ctx.node('div', 'st-voice-orb');
      orb.setAttribute('aria-hidden', 'true'); orb.dataset.state = 'idle';
      for (let i = 0; i < 5; i++) orb.append(ctx.node('span'));
      const status = ctx.node('p', 'st-voice-caption', 'Ready when you are.'), transcript = ctx.node('p', 'st-voice-transcript');
      status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); transcript.setAttribute('aria-label', 'Your spoken message');
      const actions = ctx.node('div', 'st-voice-actions'), toggle = ctx.button('Start conversation', 'st-button st-primary');
      actions.append(toggle, ctx.button('End conversation', 'st-button', () => ctx.closeDialog()));
      screen.append(orb, status, ctx.node('p', 'st-dialog-description', 'Each finished turn uses your current chat and model settings. Studio reads the reply aloud, then listens for your next turn.'), transcript, actions); content.append(screen);
      const value = { active: false, awaiting: false, phase: 'idle', epoch };
      conversation = value;
      const alive = () => conversation === value && ctx.alive(epoch) && ctx.allowed();
      value.paint = (phase, text) => {
        if (!alive()) return;
        value.phase = phase; orb.dataset.state = phase; status.textContent = text;
        toggle.textContent = value.active ? 'Pause voice' : phase === 'idle' ? 'Start conversation' : 'Resume voice';
        toggle.setAttribute('aria-pressed', String(value.active)); notify();
      };
      value.pause = text => {
        if (!alive()) return;
        value.active = false; sequence++;
        if (recognition) { const capture = recognition; recognition = null; capture.onresult = capture.onerror = capture.onend = null; try { capture.abort(); } catch {} }
        speech?.cancel(); speaking = false;
        value.paint('paused', text || 'Voice is paused. Resume when you are ready.');
      };
      const canSend = () => typeof ctx.sendVoice === 'function' && ctx.canSendVoice?.() !== false;
      const blocked = () => ctx.voiceBlockReason?.() || 'Finish the current task or clear your message draft before starting voice.';
      value.listen = () => {
        if (!alive() || !value.active || value.awaiting) return;
        if (!canSend()) { value.pause(blocked()); return; }
        let capture;
        try { capture = new Recognition(); } catch { value.pause('Speech capture could not start. Check your browser permissions.'); return; }
        recognition = capture; const results = new Map(), preview = new Map();
        capture.lang = navigator.language || 'en-US'; capture.interimResults = true; capture.continuous = false;
        const active = () => alive() && value.active && recognition === capture;
        value.paint('listening', 'Listening. Speak when you are ready.');
        capture.onresult = event => {
          if (!active()) return;
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const result = event.results[i], text = result[0]?.transcript || '';
            preview.set(i, text); if (result.isFinal) results.set(i, text);
          }
          transcript.textContent = [...preview].sort((a, b) => a[0] - b[0]).map(item => item[1]).join(' ').slice(0, 16000);
        };
        capture.onerror = event => {
          if (!active()) return;
          value.pause(({ 'not-allowed': 'Microphone permission was denied. Allow it in browser settings, then resume voice.', 'service-not-allowed': 'Speech recognition is unavailable in this browser.', 'audio-capture': 'No microphone is available. Check your device and resume voice.', 'no-speech': 'No speech was detected. Resume voice when you are ready.', network: 'The speech service could not connect. Resume voice to try again.' })[event.error] || 'Speech capture stopped. You can resume voice or type your message.');
        };
        capture.onend = () => {
          if (!active()) return;
          recognition = null;
          const text = [...results].sort((a, b) => a[0] - b[0]).map(item => item[1]).join(' ').trim().slice(0, 16000);
          if (!text) { value.pause('No speech was captured. Resume voice when you are ready.'); return; }
          if (!canSend()) { value.pause(blocked()); return; }
          value.awaiting = true; transcript.textContent = text; value.paint('thinking', 'Working on your message…');
          Promise.resolve().then(() => alive() && value.active ? ctx.sendVoice(text) : false).then(sent => {
            if (alive() && value.awaiting && sent === false) { value.awaiting = false; value.pause('The message could not be sent. Check the conversation before resuming voice.'); }
          }).catch(() => { if (alive()) { value.awaiting = false; value.pause('The message could not be completed. Check the conversation before resuming voice.'); } });
        };
        try { capture.start(); } catch { value.pause('Speech capture could not start. Check microphone permission, then resume voice.'); }
      };
      toggle.onclick = () => {
        if (!alive()) return;
        if (value.active) { value.pause(); return; }
        value.active = true;
        if (value.awaiting) value.paint('thinking', 'Waiting for your current reply…'); else value.listen();
      };
      toggle.disabled = !features.capture || !features.readback;
      if (toggle.disabled) status.textContent = !features.capture ? 'Voice conversation is unavailable in this browser. Use keyboard dictation in the message box.' : 'Spoken playback is unavailable in this browser. Dictation is still available from the microphone button.';
      toggle.setAttribute('aria-pressed', 'false'); ctx.setDialogCleanup(stop); notify();
    }
    function completed(text) {
      const value = conversation;
      if (!value || !value.awaiting) { if (!value && readReplies) speak(text); return; }
      if (!ctx.alive(value.epoch) || !ctx.allowed()) return;
      value.awaiting = false;
      if (!value.active) { value.paint('paused', 'Your reply is ready in the conversation. Resume voice when you are ready.'); return; }
      value.paint('speaking', 'Studio is speaking…');
      speak(text, ok => {
        if (conversation !== value || !value.active) return;
        if (ok) value.listen(); else value.pause('Audio could not play. Your reply is available in the conversation.');
      });
    }
    function settle(result = {}) {
      if (!conversation || !['waiting', 'failed', 'cancelled', 'stopped'].includes(result.status)) return;
      conversation.awaiting = false;
      conversation.pause(result.message || (result.status === 'waiting' ? 'Your task is paused. Review its status in the conversation before resuming voice.' : 'The task stopped. Review the conversation before resuming voice.'));
    }
    return { supported, open, openConversation, speak, stop, reset, completed, settle };
  };
})();
