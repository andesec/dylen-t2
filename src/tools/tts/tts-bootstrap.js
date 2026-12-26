    // A classic bootstrap can explain startup failures even when module loading is blocked.
    (() => {
      const startup = document.getElementById('tts-startup');
      const message = document.getElementById('tts-startup-message');
      if (location.protocol === 'file:') {
        message.textContent = 'Local TTS cannot run from a file opened directly. Start the local server, then open the link below.';
        document.getElementById('tts-local-instructions').hidden = false;
        document.getElementById('hardware-status-text').textContent = 'Local server required';
        return;
      }
      import(new URL('src/tools/tts/tts-page.js', document.baseURI).href).then(() => {
        document.getElementById('tts-controls').disabled = false;
        document.querySelectorAll('[data-tts-startup-control]').forEach(control => { control.disabled = false; });
        startup.hidden = true;
      }).catch(error => {
        console.error('[Local TTS] Startup failed', error);
        message.textContent = 'Local TTS could not start. Check your internet connection, then reload this page.';
        document.getElementById('hardware-status-text').textContent = 'Could not start';
      });
    })();
