'use strict';

function createArcadeAudio({musicEnabled, effectsEnabled}) {
  const scores = {
    exterior: {
      seconds: 1.35,
      bass: [43, 43, 48, 48, 40, 40, 45, 45],
      melody: [74, null, 76, 79, 71, null, 76, 74]
    },
    room: {
      seconds: .29,
      bass: [45, null, 52, null, 45, 57, null, 52, 43, null, 50, null, 48, null, 52, 55],
      melody: [null, 69, 72, null, 76, 74, null, 72, 67, null, 71, 74, 72, 69, 67, null]
    },
    select: {
      seconds: .225,
      bass: [41, null, 48, 53, 41, null, 48, null, 46, null, 53, 58, 48, null, 55, 48,
        38, null, 45, 50, 38, null, 45, 48, 43, null, 50, 55, 48, null, 55, 60],
      melody: [69, 72, null, 77, 76, 72, 74, null, 70, 74, null, 77, 79, 76, 72, null,
        69, 65, 69, 72, 74, null, 72, 69, 67, 70, 74, null, 76, 79, 77, null]
    }
  };
  // Each oscillator is [initial Hz, final Hz, delay seconds, duration seconds, gain, waveform].
  const cues = {
    walker: [[392,392,0,.33,.075,'triangle'], [523,523,.09,.32,.065,'triangle'],
      [659,659,.2,.46,.055,'sine']],
    neon: [[119,143,0,.16,.07,'sawtooth'], [288,432,.035,.10,.055,'triangle'],
      [432,432,.125,.20,.04,'sine']],
    door: [[143,72,0,.21,.15,'triangle'], [79,59,.08,.26,.10,'sine']],
    power: [[123,220,0,.16,.085,'triangle'], [510,850,.045,.16,.05,'sine']],
    zoom: [[105,610,0,.33,.065,'triangle'], [215,1050,.07,.28,.04,'sine']],
    title: [[349,349,0,.18,.10,'triangle'], [440,440,.09,.18,.09,'triangle'],
      [523,523,.18,.19,.085,'triangle'], [698,698,.27,.41,.07,'sine']],
    select: [[440,530,0,.075,.07,'triangle'], [660,660,.055,.13,.07,'triangle']]
  };
  const hz = note => 440 * 2 ** ((note - 69) / 12);
  let context, timer, wanted = 'silent', playing = 'silent', step = 0, nextBeat = 0;
  let musicBus, cueBus, resuming;

  function bus(gain) {
    const output = context.createGain();
    output.gain.value = gain;
    output.connect(context.destination);
    return {output, notes: new Set()};
  }

  function connect(audioContext) {
    context = audioContext;
    musicBus = bus(.34);
    cueBus = bus(.40);
  }

  function tone(channel, from, to, at, duration, volume, waveform, attack = .006) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + duration);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(volume, at + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, at + duration);
    oscillator.connect(envelope);
    envelope.connect(channel.output);
    const note = {oscillator, envelope};
    channel.notes.add(note);
    oscillator.onended = () => {
      channel.notes.delete(note);
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(at);
    oscillator.stop(at + duration + .01);
  }

  function stopNotes(channel) {
    for (const {oscillator, envelope} of channel.notes) {
      oscillator.onended = null;
      oscillator.stop();
      oscillator.disconnect();
      envelope.disconnect();
    }
    channel.notes.clear();
  }

  function musicStep(name, index, at) {
    const {bass, melody, seconds} = scores[name];
    const position = index % bass.length;
    const root = bass[position];
    const lead = melody[position];
    const dusk = name === 'exterior';
    if (root !== null) {
      const note = hz(root);
      tone(musicBus, note, note, at, seconds * (dusk ? 1.48 : .8), dusk ? .095 : .135,
        'triangle', dusk ? .19 : .012);
      if (dusk && position % 2 === 0) {
        tone(musicBus, hz(root + 19), hz(root + 19), at, seconds * 1.9, .05, 'sine', .42);
      }
    }
    if (lead !== null) {
      tone(musicBus, hz(lead), hz(lead), at + (dusk ? .14 : .013), seconds * (dusk ? .95 : .72),
        dusk ? .045 : .09, 'triangle', dusk ? .15 : .006);
    }
    if (!dusk) {
      if (position % 4 === 0) tone(musicBus, 122, 49, at, .095, .12, 'sine');
      if (position % 4 === 2) tone(musicBus, 1080, 475, at, .038, .025, 'square');
      if (position % 4 === 3) {
        const chord = hz(bass[position - 1] ?? bass[position - 3]) * 3;
        tone(musicBus, chord, chord, at, .077, .035, 'triangle');
      }
    }
  }

  function cueAt(name, at) {
    for (const [from, to, offset, duration, volume, waveform] of cues[name]) {
      tone(cueBus, from, to, at + offset, duration, volume, waveform);
    }
  }

  function ready() {
    return context?.state === 'running' && !document.hidden;
  }

  function tick() {
    // After a scheduling pause, skip the missed time so notes cannot bunch on resume.
    if (!ready() || !musicEnabled()) {
      sync();
      return;
    }
    const now = context.currentTime;
    if (nextBeat < now) nextBeat = now + .02;
    while (nextBeat < now + .18) {
      musicStep(playing, step++, nextBeat);
      nextBeat += scores[playing].seconds;
    }
  }

  function stop() {
    clearInterval(timer);
    timer = undefined;
    playing = 'silent';
    stopNotes(musicBus);
    stopNotes(cueBus);
  }

  function sync() {
    // The arcade replaces the storefront document on entry. Reattach this listener after the swap.
    document.addEventListener('visibilitychange', sync);
    if (!context) return;
    if (!ready() || !effectsEnabled()) stopNotes(cueBus);
    const next = ready() && musicEnabled() ? wanted : 'silent';
    if (next === playing) return;
    clearInterval(timer);
    timer = undefined;
    stopNotes(musicBus);
    playing = next;
    if (playing === 'silent') return;
    step = 0;
    nextBeat = context.currentTime + .05;
    tick();
    timer = setInterval(tick, 75);
  }

  function unlock() {
    if (!musicEnabled() && !effectsEnabled()) return;
    try {
      if (!context || context.state === 'closed') {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        if (context) stop();
        connect(new Audio());
        context.onstatechange = sync;
      }
      if (context.state === 'running') sync();
      else if (!resuming) {
        resuming = context.resume().then(sync).catch(() => {}).finally(() => { resuming = undefined; });
      }
    } catch {
      // Audio is an enhancement when the browser provides Web Audio.
    }
  }

  function scene(name) {
    wanted = Object.hasOwn(scores, name) ? name : 'silent';
    sync();
  }

  function cue(name) {
    if (!effectsEnabled() || !Object.hasOwn(cues, name)) return;
    if (ready()) cueAt(name, context.currentTime + .01);
    else if (resuming) {
      const requested = performance.now();
      resuming.then(() => {
        if (performance.now() - requested < 400 && ready() && effectsEnabled()) {
          cueAt(name, context.currentTime + .01);
        }
      });
    }
  }

  return { unlock, scene, cue, sync };
}

'use strict';
(() => {
  const release = {"id":"d9cf6e0ae5de48abd543","builtAt":1798820745513,"shell":"shell-d9cf6e0ae5de48abd543.html","payload":"cartridge-37a323d63005bd84576a9dd27aff402af856c0286e129d71a50f9faaa4a927b8.bin","bytes":99084732,"digest":"37a323d63005bd84576a9dd27aff402af856c0286e129d71a50f9faaa4a927b8","codec":"gzip","parts":[{"payload":"cartridge-53393030c08b9fa3b6c9c300923769506f1ba882773b5d13bd85708f0e20ee12.bin","digest":"53393030c08b9fa3b6c9c300923769506f1ba882773b5d13bd85708f0e20ee12","bytes":43326505},{"payload":"cartridge-bc4882666d5f40cf8a8a1d2927b81e285c478153fe0d2f94360339876a484e3b.bin","digest":"bc4882666d5f40cf8a8a1d2927b81e285c478153fe0d2f94360339876a484e3b","bytes":21879500},{"payload":"cartridge-3df1310dce5e21b60f7435d02184e5cf685c18505cbbfe3c936956f031b00465.bin","digest":"3df1310dce5e21b60f7435d02184e5cf685c18505cbbfe3c936956f031b00465","bytes":3578786},{"payload":"cartridge-3fafa99761b38ece694fccb7b0deebad4fd484ea31ef104ec28509a2a393404c.bin","digest":"3fafa99761b38ece694fccb7b0deebad4fd484ea31ef104ec28509a2a393404c","bytes":13583846},{"payload":"cartridge-62f40e2127f2d441731b51e6570f534a8805a8bdbf446fdfdc494188683ed05c.bin","digest":"62f40e2127f2d441731b51e6570f534a8805a8bdbf446fdfdc494188683ed05c","bytes":10110572},{"payload":"cartridge-315aebc7da9ac50ba6a27a6ef24f80191b9b8dd6b0f6551b8435292eea40b1ca.bin","digest":"315aebc7da9ac50ba6a27a6ef24f80191b9b8dd6b0f6551b8435292eea40b1ca","bytes":12521269},{"payload":"cartridge-2fc921d041c689a450cb75fbe79e0bd003f7ff38dee4eddc33784c7b32bdaeec.bin","digest":"2fc921d041c689a450cb75fbe79e0bd003f7ff38dee4eddc33784c7b32bdaeec","bytes":3484813},{"payload":"cartridge-6ab3a6a238c365ee079d42172a83dd52a857e5246debafd76badaa238f28f958.bin","digest":"6ab3a6a238c365ee079d42172a83dd52a857e5246debafd76badaa238f28f958","bytes":2726742},{"payload":"cartridge-4bc15b711fc521f868089584d63b974eab4ab8f1f4ee4dde277cc4497d355465.bin","digest":"4bc15b711fc521f868089584d63b974eab4ab8f1f4ee4dde277cc4497d355465","bytes":2703143},{"payload":"cartridge-58d3124b247eebc8a9bd0bb8e75b56e14f7acb0d2a30cc2826bcc4192a7c0a90.bin","digest":"58d3124b247eebc8a9bd0bb8e75b56e14f7acb0d2a30cc2826bcc4192a7c0a90","bytes":16669091},{"payload":"cartridge-013218bdc1cff0327558e17b9642f29590f9b8592ff1d0c6c47ce7b0947a6291.bin","digest":"013218bdc1cff0327558e17b9642f29590f9b8592ff1d0c6c47ce7b0947a6291","bytes":18625305},{"payload":"cartridge-c6ec0cf9cc5f30dc178c34540e7a70572541dd6da38dfaebd71eadae1ceb5282.bin","digest":"c6ec0cf9cc5f30dc178c34540e7a70572541dd6da38dfaebd71eadae1ceb5282","bytes":19727119},{"payload":"cartridge-7cef5b6257043284a40b06853af8e77f301d5812ccd13b4a0fef162656d2e47c.bin","digest":"7cef5b6257043284a40b06853af8e77f301d5812ccd13b4a0fef162656d2e47c","bytes":26726438},{"payload":"cartridge-d460156dbc46518d8154ac365f7a691c9183220e3d23a38206639bcb1e078e78.bin","digest":"d460156dbc46518d8154ac365f7a691c9183220e3d23a38206639bcb1e078e78","bytes":5119906},{"payload":"cartridge-8aa41c3e7e3b3cebc6991fb8ed39ffa60fd6a7e0d4576948dc59383d5fead940.bin","digest":"8aa41c3e7e3b3cebc6991fb8ed39ffa60fd6a7e0d4576948dc59383d5fead940","bytes":3939332},{"payload":"cartridge-e801fea2f6e362be4f1e51266c95c8b2dde0b22d18226a9735dccc21a083c89d.bin","digest":"e801fea2f6e362be4f1e51266c95c8b2dde0b22d18226a9735dccc21a083c89d","bytes":36396691},{"payload":"cartridge-03cf472f11c7c04ab63b3c54489a986165c305b2ab8793351e632b31b1b841dd.bin","digest":"03cf472f11c7c04ab63b3c54489a986165c305b2ab8793351e632b31b1b841dd","bytes":479664},{"payload":"cartridge-6b8b3d8892762a0b39a22a8c4c8274309934bfcafc9927a08b5c9768cc48f9ef.bin","digest":"6b8b3d8892762a0b39a22a8c4c8274309934bfcafc9927a08b5c9768cc48f9ef","bytes":2680676},{"payload":"cartridge-795d441d0b75c9faddb2cdab519a928cab53e0af9d097d21fe2e493a0bccd245.bin","digest":"795d441d0b75c9faddb2cdab519a928cab53e0af9d097d21fe2e493a0bccd245","bytes":1052291},{"payload":"cartridge-9c069119a474c447e589b693a004aa38935ab3c51a6d2914175cbd88f6c42ea1.bin","digest":"9c069119a474c447e589b693a004aa38935ab3c51a6d2914175cbd88f6c42ea1","bytes":319722},{"payload":"cartridge-3f7f30091e1a356e193c8d1175429b551f2b157e7f2c6dc86fbd8272225c48b5.bin","digest":"3f7f30091e1a356e193c8d1175429b551f2b157e7f2c6dc86fbd8272225c48b5","bytes":332509},{"payload":"cartridge-de0f334f3a4015f0aba8c26fcf3504143320e1657b59aa15d33f9446b28a1b35.bin","digest":"de0f334f3a4015f0aba8c26fcf3504143320e1657b59aa15d33f9446b28a1b35","bytes":9110},{"payload":"cartridge-965bffc76c3dbf84d13978bd228c1261b500e570cd54e101471e54d81ade14b4.bin","digest":"965bffc76c3dbf84d13978bd228c1261b500e570cd54e101471e54d81ade14b4","bytes":41607},{"payload":"cartridge-8fcbdbdfd27b49b0e2d4baabf04f96133a4e6bb1d0a39adf58de4e4a835cbc60.bin","digest":"8fcbdbdfd27b49b0e2d4baabf04f96133a4e6bb1d0a39adf58de4e4a835cbc60","bytes":261967},{"payload":"cartridge-864ba3b8a5475b2ae9c21c341ab0c79e019f04d159e279154531f4a1f261d46a.bin","digest":"864ba3b8a5475b2ae9c21c341ab0c79e019f04d159e279154531f4a1f261d46a","bytes":9443984},{"payload":"cartridge-ab87e434628c81390926afce9da7973430b9188859217c829612e330000e2905.bin","digest":"ab87e434628c81390926afce9da7973430b9188859217c829612e330000e2905","bytes":11132629},{"payload":"cartridge-f6ca6162db8d776abe15f2513c9205bc7a47e6024cdd10616ebe1bed25852c80.bin","digest":"f6ca6162db8d776abe15f2513c9205bc7a47e6024cdd10616ebe1bed25852c80","bytes":13605483},{"payload":"cartridge-3c785fe4e36bdc04347e8b4eb847b9c87285c70ecee740517351c57920e7b9e5.bin","digest":"3c785fe4e36bdc04347e8b4eb847b9c87285c70ecee740517351c57920e7b9e5","bytes":4131387},{"payload":"cartridge-40fad55f658d56c37ff408de4fc920fc706bc1a783d2ddeed732b51fdbe8c39c.bin","digest":"40fad55f658d56c37ff408de4fc920fc706bc1a783d2ddeed732b51fdbe8c39c","bytes":4564834},{"payload":"cartridge-b131e6096a9496d6c66f8df6cf0c14ad0eda5a75ef51e55875e904dce95d483e.bin","digest":"b131e6096a9496d6c66f8df6cf0c14ad0eda5a75ef51e55875e904dce95d483e","bytes":28944309},{"payload":"cartridge-571feacbe63910b53887a7ca26d6b1e76090b09621eee6954585dc098d9595c6.bin","digest":"571feacbe63910b53887a7ca26d6b1e76090b09621eee6954585dc098d9595c6","bytes":1495778},{"payload":"cartridge-59f4b84a520dd38b7bdc408c17a0d7983e8d9ea1fa29b5f873eeb7af47e038cf.bin","digest":"59f4b84a520dd38b7bdc408c17a0d7983e8d9ea1fa29b5f873eeb7af47e038cf","bytes":14730784},{"payload":"cartridge-b63ce773584293c0b7909fa4fd4940c7a4e00a3de3d345e94dcebc32a25d04ce.bin","digest":"b63ce773584293c0b7909fa4fd4940c7a4e00a3de3d345e94dcebc32a25d04ce","bytes":14613868},{"payload":"cartridge-415cc82fac9d11019a1a9c098e101c3302259e46f0a91bc2d63c8ada9e0aad7a.bin","digest":"415cc82fac9d11019a1a9c098e101c3302259e46f0a91bc2d63c8ada9e0aad7a","bytes":5780643},{"payload":"cartridge-0598fcada6387f2c7ae54a5538bf89aed1b8f5a213a0e054f8c32746683a9c16.bin","digest":"0598fcada6387f2c7ae54a5538bf89aed1b8f5a213a0e054f8c32746683a9c16","bytes":45862458}],"passwordAccess":{"v":1,"iterations":600000,"salt":"_8642n2zkkG0rabdI2rFrg","box":"yryRAs3zzESOXocOEhSuEMfvF1SPqBL8AhoPNmU4vhjTeNNuLVsV83QMX9kVLkpvfCIK0yXs1O_BqNAQ"}};
  const base = new URL('./', location.href);
  const scopePrefix = 'private-arcade:' + base.pathname + ':';
  const cacheName = scopePrefix + 'release-' + release.id;
  const storageKey = scopePrefix + 'invitation';
  const shell = document.querySelector('main[data-phase]');
  const status = document.querySelector('#status');
  const hint = document.querySelector('#hint');
  const phaseLabel = document.querySelector('#phase-label');
  const transfer = document.querySelector('#transfer');
  const progress = document.querySelector('#progress');
  const transferDetail = document.querySelector('#transfer-detail');
  const form = document.querySelector('#unlock');
  const input = document.querySelector('#invite');
  const retry = document.querySelector('#retry');
  const checkUpdateButton=document.querySelector('#check-update');
  let cache, decryptionKey, shellSetup, keySaved=false, activeLoad=null;
  let updateDialog, checkingUpdate, doorTarget;
  const storefront = document.querySelector('#storefront');
  const door = document.querySelector('#arcade-door');
  const doorStatus = document.querySelector('#arcade-door-status');
  const doorProgress = document.querySelector('#arcade-door-progress');
  const updateDoor = document.querySelector('#arcade-door-update');
  const entryShot = document.querySelector('#arcade-entry-shot');
  const expeditionCabinet = document.querySelector('#expedition-cabinet').content;
  const frontierCabinet = document.querySelector('#frontier-cabinet').content;
  const rowArt = document.querySelector('#end-cabinet').dataset.row;
  const studioCard = document.querySelector('#arcade-studio-card');
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  const audio = createArcadeAudio({
    musicEnabled: () => readSetting('pilgrim-cup-v1-sound') !== 'false' && readSetting('pilgrim-cup-v1-music') !== 'false',
    effectsEnabled: () => readSetting('pilgrim-cup-v1-sound') !== 'false' && readSetting('pilgrim-cup-v1-effects') !== 'false'
  });
  function bindArcadeAudio() {
    const activate = event => { if (event.isTrusted) audio.unlock(); };
    window.addEventListener('click', activate, true);
    window.addEventListener('keydown', activate, true);
    window.addEventListener('arcade-audio-settings', audio.sync);
  }
  bindArcadeAudio();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const updateTransitionKey = scopePrefix + 'opening-verified-update';
  const resumingDoorUpdate = (() => {
    const url = new URL(location.href);
    const entry = url.searchParams.get('enter-updated');
    if (entry !== null) {
      url.searchParams.delete('enter-updated');
      try { history.replaceState(history.state, '', url.href); } catch {}
      return entry === release.id;
    }
    try {
      const continuing = sessionStorage.getItem(updateTransitionKey) === release.id;
      sessionStorage.removeItem(updateTransitionKey);
      return continuing;
    } catch { return false; }
  })();
  async function fade(element, from, to, duration) {
    await element.animate([{opacity:from},{opacity:to}],
      {duration,easing:'ease-in-out',fill:'forwards'}).finished.catch(() => {});
  }
  const openingFilm = (async () => {
    if (resumingDoorUpdate || reducedMotion.matches) {
      storefront.dataset.settled = 'true';
      if (reducedMotion.matches) studioCard.hidden = true;
      return;
    }
    const skip=document.createElement('button');
    skip.type='button';
    skip.id='skip-arcade-intro';
    skip.textContent='Skip intro ›';
    document.body.append(skip);
    let skipped=false;
    const interrupted=new Promise(resolve=>{
      skip.onclick=()=>{
        skipped=true;
        studioCard.getAnimations({subtree:true}).forEach(animation=>animation.cancel());
        resolve();
      };
    });
    // A quick password submission should not wait for the remaining film.
    const finishIntro=()=>skip.click();
    form.addEventListener('submit',finishIntro,{once:true});
    const waitFor=task=>Promise.race([task,interrupted]);
    const art = [...storefront.querySelectorAll('img')];
    const exteriorReady = Promise.race([
      Promise.all(art.map(image => image.decode?.().catch(() => {}))),
      delay(4000)
    ]);
    const logo = studioCard.querySelector('img');
    const logoReady = await waitFor(Promise.race([logo.decode().then(() => true, () => false), delay(1500)]));
    if (logoReady) {
      audio.cue('walker');
      await fade(logo,0,1,1000);
      if (!skipped) await waitFor(delay(1000));
      if (!skipped) await fade(logo,1,0,550);
    }
    if (!skipped) await waitFor(exteriorReady);
    storefront.dataset.lit = 'true';
    audio.scene('exterior');
    audio.cue('neon');
    const durationMs = parseFloat(getComputedStyle(storefront).getPropertyValue('--opening-duration'));
    const timeLapse = delay(Number.isFinite(durationMs) ? durationMs : 4000);
    if (!skipped) await fade(studioCard,1,0,500);
    studioCard.hidden = true;
    if(!shell.hidden)skip.remove();
    if (!shell.hidden && !form.hidden && document.activeElement === document.body) input.focus({preventScroll:true});
    if (!skipped) await waitFor(timeLapse);
    form.removeEventListener('submit',finishIntro);
    if(skipped)storefront.dataset.settled='true';
    skip.remove();
  })();
  let busy = false;
  let retryInvitation = '';
  let gameHtml = null, scenes;
  let requestedEntry = new URLSearchParams(location.search).get('m');
  const number=new URLSearchParams(location.search).get('flight');
  let directFlight=!requestedEntry&&/^(0[1-9]|10|11|12|13|14|15|16|17|18|19|20|21|all)$/.test(number||'')?number:null;

  function readSetting(name) {
    try { return localStorage.getItem(name); } catch { return null; }
  }
  function saveSetting(name, value) {
    try { localStorage.setItem(name, value); return true; } catch { return false; }
  }
  window.__arcadeRelease = release.id;
  window.__arcadeCheckUpdate = checkUpdate;
  window.__arcadeOfflineReady = false;

  async function registerWorker(target) {
    const url = new URL('sw.js', base);
    url.searchParams.set('v', target.id);
    url.searchParams.set('attempt', Date.now());
    // A legacy worker cannot reject a stale script at its own URL. Check the
    // same qualified URL before it can replace the current registration.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, {cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal});
      if (!response.ok || response.url !== url.href) throw Error('worker');
      const source = await response.text();
      const config = source.match(/^const release = (\{[^\r\n]+\});$/m)?.[1];
      const candidate = JSON.parse(config || 'null');
      if (candidate?.id !== target.id || candidate.builtAt !== target.builtAt) throw Error('worker');
    } finally { clearTimeout(timeout); }
    return navigator.serviceWorker.register(url, {scope: base.href, updateViaCache:'none'});
  }

  let newerBuild=false, updateProbe, loadingProbe;
  function displayUpdate(target){
    newerBuild=!!target && target.id!==release.id && target.builtAt>release.builtAt;
    const button=document.getElementById('room-update');
    if(button){
      button.classList.toggle('available',newerBuild);
      button.setAttribute('aria-label',newerBuild?'Update available':'Update');
    }
  }
  function publishedRelease(){
    if(!updateProbe) updateProbe=readPublishedRelease().then(target=>{
      displayUpdate(target);
      return target;
    }).finally(()=>{updateProbe=null});
    return updateProbe;
  }
  async function readPublishedRelease() {
    const url = new URL('play.html', base);
    url.searchParams.set('arcade-check', Date.now());
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, {cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal:controller.signal});
      if (!response.ok || !response.url || new URL(response.url).origin !== base.origin || !response.headers.get('Content-Type')?.includes('text/html')) throw Error('release');
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const id = doc.querySelector('meta[name="private-arcade-build"]')?.content;
      const builtAt = Number(doc.querySelector('meta[name="private-arcade-build-time"]')?.content);
      if (!/^[a-f0-9]{20}$/.test(id) || !Number.isSafeInteger(builtAt) || builtAt <= 0 ||
          !doc.querySelector('script[src="./launcher-' + id + '.js"]')) throw Error('release');
      return {id, builtAt};
    } finally { clearTimeout(timeout); }
  }

  function identify(worker, message, timeout = 800) {
    if (!worker) return Promise.resolve(null);
    return new Promise(resolve => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => finish(null), timeout);
      function finish(value) {
        clearTimeout(timer);
        channel.port1.close();
        resolve(value);
      }
      channel.port1.onmessage = event => finish(event.data);
      try { worker.postMessage(message, [channel.port2]); }
      catch { finish(null); }
    });
  }

  // Count inactivity, not elapsed time. An older iPad can legitimately
  // still be receiving and checking a cartridge after several minutes.
  function installNotice(event, target) {
    const data = event.data;
    if (data?.id !== target.id || event.source?.state !== 'installing') return null;
    let url;
    try { url = new URL(event.source.scriptURL); } catch { return null; }
    if (url.origin !== base.origin || url.pathname !== new URL('sw.js', base).pathname ||
        url.searchParams.get('v') !== target.id ||
        (url.searchParams.get('attempt') || '') !== data.attempt) return null;
    if (data.type === 'arcade-update-download') {
      return Number.isSafeInteger(data.bytes) && Number.isSafeInteger(data.size) &&
        data.bytes > 0 && data.bytes <= data.size && data.size <= 100*1024*1024 ? data : null;
    }
    if (data.type !== 'arcade-update-progress' || !Number.isSafeInteger(data.total) ||
        data.total < 1 || data.total > 128 || !Number.isSafeInteger(data.completed) ||
        data.completed < 1 || data.completed > data.total) return null;
    return data;
  }

  async function waitForRelease(target) {
    if (!('serviceWorker' in navigator)) return false;
    if (checkingUpdate?.id === target.id) return checkingUpdate.ready;
    if (checkingUpdate?.builtAt >= target.builtAt) return false;
    const ready = (async () => {
      const installedVersion = worker => identify(worker, 'arcade-installation');
      const isTarget = current => current?.id === target.id && current.builtAt === target.builtAt;
      const existing = await navigator.serviceWorker.getRegistration(base.href);
      const current = await installedVersion(existing?.active || navigator.serviceWorker.controller);
      if (isTarget(current) && existing?.active === navigator.serviceWorker.controller) return true;
      if (current?.builtAt >= target.builtAt && !isTarget(current)) return false;
      return new Promise(resolve => {
        const observed = new Set();
        const nudged = new Set();
        let reg, finished = false;
        const poll = setInterval(check, 1500);
        let timeout;
        function arm() {
          clearTimeout(timeout);
          timeout = setTimeout(async () => {
            const last = timeout;
            await check();
            if (!finished && last === timeout) finish(false);
          }, 180000);
        }
        function activity(event) {
          if (!finished && installNotice(event, target)) arm();
        }
        navigator.serviceWorker.addEventListener('message', activity);
        arm();
        function finish(value) {
          if (finished) return;
          finished = true;
          clearInterval(poll);
          clearTimeout(timeout);
          navigator.serviceWorker.removeEventListener('message', activity);
          reg?.removeEventListener('updatefound', observe);
          navigator.serviceWorker.removeEventListener('controllerchange', check);
          for (const worker of observed) worker.removeEventListener('statechange', check);
          resolve(value);
        }
        async function check() {
          const controlling = await installedVersion(navigator.serviceWorker.controller);
          if (finished) return;
          if (isTarget(controlling)) return finish(true);
          const waiting = reg?.waiting || existing?.waiting;
          if (waiting && isTarget(await installedVersion(waiting))) {
            if (!nudged.has(waiting)) {
              nudged.add(waiting);
              try { waiting.postMessage('arcade-activate'); } catch {}
            }
            // Chromium can hold a complete worker in waiting after a
            // history restore. A current worker can open its verified cache.
            if (controlling?.cachedNavigation) finish(true);
          } else if (observed.size && [...observed].every(worker => worker.state === 'redundant')) {
            finish(false);
          }
        }
        const hasTargetScript = worker => worker && new URL(worker.scriptURL).searchParams.get('v') === target.id;
        function observe() {
          const worker = reg?.installing || reg?.waiting;
          if (hasTargetScript(worker) && !observed.has(worker)) {
            arm();
            observed.add(worker);
            worker.addEventListener('statechange', check);
          }
          check();
        }
        navigator.serviceWorker.addEventListener('controllerchange', check);
        if (isTarget(current) || hasTargetScript(existing?.waiting) || hasTargetScript(existing?.installing)) {
          reg = existing;
          reg?.addEventListener('updatefound', observe);
          observe();
          return;
        }
        registerWorker(target).then(result => {
          if (finished) return;
          reg = result;
          reg.addEventListener('updatefound', observe);
          observe();
          if (!reg.installing && !reg.waiting && new URL(reg.active?.scriptURL || base.href).searchParams.get('v') !== target.id) finish(false);
        }, () => finish(false));
      });
    })();
    checkingUpdate = {...target, ready};
    try { return await ready; } finally {
      if (checkingUpdate?.ready === ready) checkingUpdate = undefined;
    }
  }

  function canOpenUpdate() {
    return !activeLoad && (!input.isConnected || !input.value.trim()) && (!busy || keySaved);
  }

  function openUpdate(entry, enterUpdated) {
    const url = new URL(base);
    if (/^[2-7]$/.test(entry || '')) url.searchParams.set('m', entry);
    if(directFlight&&!entry)url.searchParams.set('flight',directFlight);
    if (enterUpdated) url.searchParams.set('enter-updated', enterUpdated);
    location.replace(url.href);
  }

  function watchInstallProgress(target, report) {
    let verifiedCount = 0;
    let totalCount = 0;
    let progressWorker;
    const onProgress = event => {
      const data = installNotice(event, target);
      if (!data || (progressWorker && progressWorker !== event.source)) return;
      if (data.type === 'arcade-update-download') {
        const mb = n => (n / 1e6).toFixed(1);
        const description = data.bytes === data.size ? 'Checking download…' :
          'Downloading ' + mb(data.bytes) + ' of ' + mb(data.size) + ' MB';
        report(data.bytes, data.size, description);
        return;
      }
      if ((totalCount && data.total !== totalCount) || data.completed < verifiedCount) return;
      progressWorker = event.source;
      totalCount = data.total;
      verifiedCount = data.completed;
      report(verifiedCount, totalCount);
    };
    navigator.serviceWorker?.addEventListener('message', onProgress);
    return () => navigator.serviceWorker?.removeEventListener('message', onProgress);
  }

  async function checkUpdate(canReload = () => true) {
    if (updateDialog?.isConnected) return;
    const previous = document.activeElement;
    const dialog = document.createElement('dialog');
    updateDialog = dialog;
    dialog.id = 'arcade-update-dialog';
    dialog.className = 'arcade-transfer-dialog';
    const ui=boarding(dialog,{name:'Game updates',heading:'arcade-update-heading',action:'Close'});
    const {message,meter,cancel:close,again:retry}=ui;
    meter.setAttribute('aria-label','Downloading and verifying game update');
    meter.hidden=true;
    retry.textContent='Retry update';retry.dataset.updateRetry='';
    const apply=document.createElement('button');apply.type='button';apply.textContent='Open update';
    apply.dataset.updateApply='';apply.hidden=true;retry.after(apply);
    close.onclick = () => dialog.close();
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (previous?.isConnected) previous.focus({preventScroll:true});
    });
    dialog.addEventListener('keydown', e => e.stopPropagation());
    document.body.append(dialog);
    dialog.showModal();
    close.focus();
    apply.onclick = () => {
      if (!canReload()) {
        message.textContent = 'Return to the arcade menu to open the update.';
        return;
      }
      if (!canOpenUpdate()) {
        message.textContent = 'Finish opening your invitation first, then check again.';
        return;
      }
      openUpdate();
    };
    async function run() {
      retry.hidden = true;
      if (navigator.onLine === false) {
        message.textContent = 'You’re offline. Connect to check for updates.';
        retry.hidden = false;
        return;
      }
      message.textContent = 'Checking for updates…';
      let target;
      try { target = await publishedRelease(); } catch {
        message.textContent = navigator.onLine === false
          ? 'You’re offline. Connect to check for updates.'
          : 'Couldn’t check for updates. Try again when connected.';
        retry.hidden = false;
        return;
      }
      if (target.id === release.id || target.builtAt <= release.builtAt) {
        message.textContent = 'You’re up to date.';
        return;
      }
      message.textContent = 'Preparing update…';
      meter.removeAttribute('value');
      meter.hidden = false;
      const stopProgress = watchInstallProgress(target, (verifiedCount, totalCount, download) => {
        if (!dialog.open) return;
        meter.max = totalCount;
        meter.value = verifiedCount;
        if (download) { message.textContent = download; return; }
        const noun = totalCount === 1 ? 'file' : 'files';
        const finishing = verifiedCount === totalCount ? ' · Finishing update…' : '';
        message.textContent = verifiedCount + ' of ' + totalCount + ' game ' + noun + ' verified' + finishing;
      });
      let ready;
      try { ready = await waitForRelease(target).catch(() => false); }
      finally { stopProgress(); }
      meter.hidden = true;
      if (!ready) {
        message.textContent = 'The update paused. Keep this app open and tap Retry update. Your current game is still available.';
        retry.hidden = false;
        if (dialog.open) retry.focus({preventScroll:true});
        return;
      }
      message.textContent = 'Update ready.';
      apply.hidden = false;
    }
    retry.onclick = run;
    await run();
  }

  function doorState(state, message) {
    storefront.dataset.state = state;
    doorStatus.textContent = message || (state === 'loading' ? 'Loading…' : '');
    doorProgress.hidden = !['loading','installing'].includes(state);
    door.hidden = !['enter','update','failed','unchecked','rechecking'].includes(state);
    updateDoor.hidden = !['update','failed','unchecked'].includes(state);
    updateDoor.firstElementChild.textContent = state === 'unchecked' ? 'CHECK AGAIN' : 'UPDATE GAME!';
  }

  async function checkDoor() {
    await openingFilm;
    const checking = storefront.dataset.state === 'unchecked' ? 'rechecking' : 'checking';
    doorState(checking, 'Checking for updates…');
    // A remote version check should never hold a ready local game hostage.
    const revealDoor=setTimeout(()=>{
      if(gameHtml&&storefront.dataset.state===checking){
        door.hidden=false;
        if(document.activeElement===document.body)door.focus({preventScroll:true});
      }
    },700);
    let installed, target;
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.getRegistration(base.href);
        installed = await identify(registration?.active, 'arcade-installation');
      } catch { /* The hosted check can still succeed without a local worker. */ }
    }
    if (navigator.onLine !== false) {
      try { target = await (loadingProbe || publishedRelease()); loadingProbe=null; }
      catch { /* Keep the installed game playable if the host cannot be reached. */ }
    }
    clearTimeout(revealDoor);
    if (storefront.dataset.state !== checking) return;
    const checkedHost = Boolean(target);
    // A verified newer installation can also be opened entirely offline.
    if (installed?.builtAt > (target?.builtAt || 0)) target = installed;
    if (target && target.builtAt > release.builtAt && target.id !== release.id) {
      doorTarget = target;
      doorState('update', 'A new version is available.');
    } else {
      if (checkedHost) doorState('enter', '');
      else doorState('unchecked', navigator.onLine === false
        ? 'Offline. Your saved game is ready to play.'
        : 'Couldn’t check for updates. You can still enter the arcade.');
    }
    if (document.activeElement === document.body) door.focus({preventScroll:true});
  }

  async function installDoorUpdate() {
    if (!gameHtml) return;
    if (!['update','failed'].includes(storefront.dataset.state) || !doorTarget) return;
    doorState('installing','Downloading and verifying update…');
    doorProgress.removeAttribute('value');
    const stopProgress = watchInstallProgress(doorTarget, (done,total,download) => {
      doorProgress.max = total; doorProgress.value = done;
      doorStatus.textContent = download || done + ' of ' + total + ' update files verified';
    });
    let ready;
    try { ready = await waitForRelease(doorTarget); }
    catch { ready = false; }
    finally { stopProgress(); }
    if (ready) {
      doorStatus.textContent = 'Update installed. Opening the new edition…';
      try {
        if (!reducedMotion.matches) {
          studioCard.hidden = false;
          await fade(studioCard,0,1,340);
        }
        openUpdate(requestedEntry, doorTarget.id);
        return;
      } catch { studioCard.hidden = true; }
    }
    doorState('failed','Keep the arcade open and tap UPDATE GAME! to retry, or enter this edition.');
    door.focus({preventScroll:true});
  }
  door.addEventListener('click', () => {
    if (gameHtml && !door.hidden && ['enter','update','failed','unchecked','rechecking','checking'].includes(storefront.dataset.state)) openArcade();
  });
  updateDoor.addEventListener('click', () => {
    if (storefront.dataset.state === 'unchecked') checkDoor();
    else installDoorUpdate();
  });
  const phaseLabels = {
    invitation:'Family arcade',download:'Transfer',verify:'Integrity check',unlocking:'Private access',
    opening:'Arcade setup',preparing:'Offline setup',offline:'Saved on this device',ready:'Family arcade',error:'Try again'
  };
  function show(phase, message, detail = '') {
    const needsInput = phase === 'invitation' || phase === 'error';
    if (phase === 'error' || (needsInput && resumingDoorUpdate)) studioCard.hidden = true;
    document.body.classList.toggle('arcade-needs-input', needsInput);
    shell.hidden = !needsInput;
    if(needsInput&&studioCard.hidden)document.getElementById('skip-arcade-intro')?.remove();
    if(!needsInput&&storefront.dataset.state==='loading'){
      doorStatus.textContent=message;
      if(phase!=='download')doorProgress.removeAttribute('value');
    }
    shell.dataset.phase = phase;
    phaseLabel.textContent = phaseLabels[phase];
    status.textContent = message;
    hint.textContent = detail;
    hint.hidden = !detail;
    transfer.hidden = phase !== 'download';
  }

  const sizeText = bytes => (bytes / 1e6).toFixed(1) + ' MB';
  function downloadProgress(bytes) {
    progress.max = release.bytes;
    progress.value = bytes;
    doorProgress.max = release.bytes;
    doorProgress.value = bytes;
    if(shell.dataset.phase==='download'&&storefront.dataset.state==='loading'){
      const label='Loading arcade · '+Math.min(100,Math.floor(bytes*100/release.bytes))+'%';
      if(doorStatus.textContent!==label)doorStatus.textContent=label;
    }
    transferDetail.textContent = sizeText(bytes) + ' of ' + sizeText(release.bytes);
  }

  function invitationKey(invitation) {
    let fragment = invitation.trim();
    if (/^https?:\/\//i.test(fragment)) {
      try { fragment = new URL(fragment).hash; } catch { return ''; }
    }
    if (fragment.startsWith('#')) fragment = fragment.slice(1);
    if (fragment.startsWith('k=')) fragment = fragment.slice(2);
    return /^[A-Za-z0-9_-]{43}$/.test(fragment) ? fragment : '';
  }

  // The password opens an envelope carried in the private invitation fragment.
  // The public site never receives the envelope or the family's password.
  const pendingGrantKey=scopePrefix+'pending-family-link';
  const grantPattern=/^f=1\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{80}$/;
  let pendingGrant=readSetting(pendingGrantKey)||'';
  function invitationGrant(value){
    let fragment=value.trim();
    if (/^https?:\/\//i.test(fragment)){
      try{
        const url=new URL(fragment);
        if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return '';
        fragment=url.hash;
      }catch{return ''}
    }
    fragment=fragment.replace(/^#/,'');
    return grantPattern.test(fragment)?fragment:'';
  }
  function unpack64(text){
    return Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  }
  function pack64(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  }

  const isHomeApp=()=>navigator.standalone===true || matchMedia('(display-mode: standalone)').matches;
  const isAppleBrowser=()=>!isHomeApp() && (navigator.standalone===false || /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));
  const enrollmentTTL=1800;
  const enrollmentBox={name:'arcade_enrollment_box',path:base.pathname+'__home-enrollment-box'};
  const enrollmentSeed={name:'arcade_enrollment_seed',path:base.pathname+'__home-enrollment-seed'};
  const enrollmentContext=new TextEncoder().encode(base.href+'|arcade-home-v1');

  function setEnrollmentCookie({name,path},value='') {
    document.cookie=name+'='+value+'; Path='+path+'; Max-Age='+(value?enrollmentTTL:0)+'; Secure; SameSite=Strict';
  }

  async function enrollmentController() {
    if (!('serviceWorker' in navigator)) return null;
    async function current() {
      const worker=navigator.serviceWorker.controller;
      const supported=await identify(worker,'arcade-enrollment-frame');
      return supported===true && worker===navigator.serviceWorker.controller ? worker : null;
    }
    const existing=await current();
    if(existing)return existing;
    let timeout;
    try{
      return await Promise.race([
        waitForRelease(release).then(current),
        new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),8500);})
      ]);
    }catch{return null;}
    finally{clearTimeout(timeout);}
  }

  function getEnrollmentCookie(worker,{name,path}) {
    // The worker serves these frame documents locally and never fetches
    // their paths. A real scoped Document is needed for the cookie getter.
    if(worker!==navigator.serviceWorker.controller)return Promise.resolve('');
    return new Promise(resolve=>{
      const frame=document.createElement('iframe');
      const timeout=setTimeout(()=>finish(''),1800);
      function finish(value) {
        clearTimeout(timeout);
        frame.remove();
        resolve(value);
      }
      frame.hidden=true;
      frame.title='Private Home Screen setup';
      frame.onload=()=>{
        try{
          const page=frame.contentDocument;
          if(!page?.querySelector('meta[name="arcade-enrollment-frame"]'))return finish('');
          const cookie=page.cookie.split(';').map(row=>row.trim()).find(row=>row.startsWith(name+'='));
          finish(cookie?.slice(name.length+1) || '');
        }catch{finish('');}
      };
      frame.onerror=()=>finish('');
      frame.src=path;
      document.body.append(frame);
    });
  }

  function clearHomeEnrollment() {
    try {
      setEnrollmentCookie(enrollmentBox);
      setEnrollmentCookie(enrollmentSeed);
    } catch {}
  }

  async function issueHomeEnrollment(token) {
    if (!isAppleBrowser() || !invitationKey(token)) return false;
    try {
      const seed=crypto.getRandomValues(new Uint8Array(32));
      const key=await crypto.subtle.importKey('raw',seed,'AES-GCM',false,['encrypt']);
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const expires=Date.now()+enrollmentTTL*1000;
      const data=new TextEncoder().encode(expires+':'+token);
      const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enrollmentContext},key,data));
      const box=pack64([...iv,...encrypted]), wrappingSeed=pack64(seed);
      // iPadOS 17.2+ copies site cookies at Add to Home Screen. The box and
      // its seed have disjoint paths and neither exposes the cartridge key.
      setEnrollmentCookie(enrollmentBox,box);
      setEnrollmentCookie(enrollmentSeed,wrappingSeed);
      return true;
    } catch { return false; }
  }

  async function readHomeEnrollment() {
    if (!isHomeApp()) return '';
    try {
      const worker=await enrollmentController();
      if(!worker)return '';
      const [encodedBox,encodedSeed]=await Promise.all([getEnrollmentCookie(worker,enrollmentBox),getEnrollmentCookie(worker,enrollmentSeed)]);
      if(!/^[A-Za-z0-9_-]{114}$/.test(encodedBox)||!/^[A-Za-z0-9_-]{43}$/.test(encodedSeed))return '';
      const box=unpack64(encodedBox);
      const key=await crypto.subtle.importKey('raw',unpack64(encodedSeed),'AES-GCM',false,['decrypt']);
      const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:box.subarray(0,12),additionalData:enrollmentContext},key,box.subarray(12));
      const [expires,token]=new TextDecoder().decode(data).split(':');
      const remaining=Number(expires)-Date.now();
      return remaining>0 && remaining<=enrollmentTTL*1000 ? invitationKey(token) : '';
    } catch { return ''; }
  }
  async function unseal(key,box){
    const bytes=unpack64(box);
    return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12)));
  }
  async function familyToken(password){
    const [,salt,box]=pendingGrant.split('.');
    const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
    const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:unpack64(salt),iterations:310000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['decrypt']);
    const raw=await unseal(key,box);
    return pack64(raw);
  }
  async function unlockRootPassword(value){
    const password = value.normalize('NFKC').trim().toLowerCase();
    const access = release.passwordAccess;
    if (!password || password.length > 256 || access?.v !== 1) throw Error('password');
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({
      name:'PBKDF2', salt:unpack64(access.salt), iterations:access.iterations, hash:'SHA-256',
    }, material, {name:'AES-GCM', length:256}, false, ['decrypt']);
    const box = unpack64(access.box);
    const raw = new Uint8Array(await crypto.subtle.decrypt({
      name:'AES-GCM', iv:box.subarray(0,12),
      additionalData:new TextEncoder().encode('Super Splash Bros. & Sisters family password v1'),
    }, key, box.subarray(12)));
    if (raw.length !== 32) throw Error('password');
    return pack64(raw);
  }
  function requestFamilyPassword(retry=false, empty=false){
    const detail=empty?'Type the family password, then tap Unlock arcade.':retry?'Check the password and try again.':'Use the family password the first time you play here.';
    show('invitation',retry?'Try the family password again':empty?'Password needed':'Unlock the arcade',detail);
    form.hidden=false;
    input.type='password';
    form.querySelector('label').textContent='Family password';
    input.placeholder='';
    input.value='';
    input.setAttribute('aria-invalid',String(retry||empty));
    form.querySelector('button').textContent='Unlock arcade';
    input.focus({preventScroll:true});
  }

  function prepareFamilySharing(){
    const link = base.href;
    window.__arcadeShareFamily = async button => {
      try {
        if (navigator.share) {
          await navigator.share({title:'Super Splash Bros. & Sisters',url:link});
          return;
        }
        await navigator.clipboard.writeText(link);
        button.textContent='Game link copied';
      } catch (error) {
        if (error.name !== 'AbortError') window.prompt('Copy the game link',link);
      }
    };
  }

  async function readEnvelope(response, part, onProgress) {
    if(!response.ok)throw Error('download');
    const length=Number(response.headers.get('content-length'));
    if(length&&length!==part.bytes&&!response.headers.get('content-encoding'))throw Error('damage');
    let bytes;
    if(response.body?.getReader){
      bytes=new Uint8Array(part.bytes);
      const reader=response.body.getReader();
      let count=0,last=0;
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          if(count+value.length>bytes.length){await reader.cancel();throw Error('damage');}
          bytes.set(value,count);count+=value.length;
          if(count-last>=65536){onProgress?.(count);last=count;}
        }
      }finally{reader.releaseLock();}
      if(count!==bytes.length)throw Error('damage');
    }else bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length!==part.bytes)throw Error('damage');
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(digest,n=>n.toString(16).padStart(2,'0')).join('')!==part.digest)throw Error('damage');
    return bytes;
  }
function arcadePackageSource(part,logical){
  const i=release.parts.indexOf(part);
  if(i!==2&&i!==29&&i!==30&&i!==31&&i!==32&&i!==33&&i!==34)return logical;
  if(!/^[a-f0-9]{64}$/.test(part.digest)||part.payload!=='cartridge-'+part.digest+'.bin')throw Error('damage');
  return new URL('/pocket-arcade-packs/'+part.payload,base).href;
}
  async function openPart(part, signal, first=false, update){
    const url=new URL(part.payload,base).href;
    let bytes, stored=false;
    if(cache)try{
      const candidate=await cache.match(url);
      if(candidate){bytes=await readEnvelope(candidate,part);stored=true;}
    }catch{try{await cache.delete(url);}catch{}}
    if(!bytes&&cache)try{
      const candidate=await caches.match(url);
      if(candidate)bytes=await readEnvelope(candidate,part);
    }catch{}
    signal?.throwIfAborted();
    if(!bytes){
      update?.(0,part.bytes,'Downloading');
      if(first){show('download','Downloading the game','Keep this tab open while the files arrive.');downloadProgress(0);}
      let response;
      try{response=await fetch(arcadePackageSource(part,url),{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});}
      catch(e){if(signal?.aborted)throw e;throw Error('download');}
      try{bytes=await readEnvelope(response,part,first?downloadProgress:count=>update?.(count,part.bytes,"Downloading"));}
      catch(error){if(signal?.aborted||error.message==='damage')throw error;throw Error('download');}
    }
    signal?.throwIfAborted();
    if(!first)update?.(part.bytes,part.bytes,'Opening files');
    if(first)show('verify','Verifying game files');
    if(first)show('unlocking','Checking your invitation');
    let plain;
    try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},decryptionKey,bytes.subarray(12));}
    catch{throw Error(first?'invite':'damage');}
    if(!first)update?.(part.bytes,part.bytes,'Unpacking files');
    if(first)show('opening','Preparing the arcade');
    let text;
    try{text=release.codec==='gzip'?await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text():new TextDecoder().decode(plain);}
    catch{throw Error('damage');}
    let value=text;
    if(part!==release)try{value=JSON.parse(text);}catch{throw Error('damage');}
    signal?.throwIfAborted();
    if(cache)try{
      if(!stored)await cache.put(url,new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));
      const index=release.parts.indexOf(part);
      if(index>=0)await cache.put(new URL('part-'+index+'-'+release.id,base).href,new Response(part.digest));
    }catch{}
    signal?.throwIfAborted();
    return value;
  }
  async function importInvitation(token){
    const encoded=token.replace(/-/g,'+').replace(/_/g,'/');
    const raw=Uint8Array.from(atob(encoded+'='),c=>c.charCodeAt(0));
    if(btoa(String.fromCharCode(...raw)).replace(/=+$/,'')!==encoded)throw Error('invite');
    return crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);
  }
  // Install the exact shell that opens these bytes. Recheck the active worker
  // on every online launch so a future family release can arrive in one visit.
  async function prepareOffline(cache) {
    if (!cache || !('serviceWorker' in navigator)) return false;
    const shellUrl = new URL(release.shell, base).href;
    const ready = await waitForRelease(release);
    return ready && !!(await cache.match(shellUrl));
  }

  const fullMarker=new URL('full-'+release.id,base).href;
  const prefetchedMarker=new URL('prefetched-'+release.id,base).href;
  async function hasAll(){
    if(!cache||!keySaved)return false;
    if(!(await cache.match(fullMarker))&&!(await cache.match(prefetchedMarker)))return false;
    const urls=[release.shell,...[release,...release.parts].map(p=>p.payload)];
    for(const url of urls)if(!(await cache.match(new URL(url,base).href)))return false;
    return true;
  }
// The very same component accompanies a game from device check to first frame.
// It never downloads an illustration. Flight artwork comes from the open board.
function boarding(root,{name,art,series,heading='arcade-transfer-heading',action='Cancel',retry=true}={}) {
  if(!document.getElementById('arc-load-style')){
    const style=document.createElement('style');style.id='arc-load-style';style.textContent="/* Works before and after the arcade replaces the invitation document. */\n:is(#flightStatus,dialog,section)[data-boarding]{\n position:fixed;inset:0;transform:none;margin:0;z-index:8001;\n width:100%;height:100%;max-width:none;max-height:none;\n border:0;border-radius:0;\n padding:max(12px,env(safe-area-inset-top)) max(14px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(14px,env(safe-area-inset-left));\n box-sizing:border-box;overflow:auto;overscroll-behavior:contain;\n background:radial-gradient(ellipse at 80% 0%,#432925,transparent 70%),#130f16;\n color:#fff4db;text-align:left;box-shadow:none;\n font:600 16px/1.3 -apple-system,BlinkMacSystemFont,\"Helvetica Neue\",Arial,sans-serif;\n color-scheme:dark;-webkit-text-size-adjust:100%;\n}\n:is(#flightStatus,dialog[open],section)[data-boarding]:not([hidden]){display:flex}\n:is(#flightStatus,dialog,section)[data-boarding] [hidden],#flightStatus[hidden]{display:none!important}\ndialog[data-boarding]::backdrop{background:#130f16}\n[data-boarding] .arc-sheet{\n box-sizing:border-box;margin:auto;width:min(700px,100%);border:1px solid #f2bc7547;\n border-radius:14px;background:#1a141b;box-shadow:0 16px 60px #07050a75;overflow:hidden\n}\n[data-boarding] .arc-scene{\n position:relative;isolation:isolate;display:flex;flex-direction:column;justify-content:flex-end;\n padding:clamp(17px,3vw,34px);min-height:clamp(114px,26dvh,244px);\n box-sizing:border-box;background:linear-gradient(117deg,#281a21,#693c2c)\n}\n[data-boarding] .arc-scene::before{\n content:\"\";position:absolute;inset:0;z-index:-1;\n background:linear-gradient(90deg,#130e16e8,#150f1799 31%,transparent 80%),linear-gradient(0deg,#1a141b,transparent 82%)\n}\n[data-boarding] .arc-scene img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 33%;z-index:-2;opacity:1}\n[data-boarding] .arc-series{\n color:#ffca81;letter-spacing:.11em;font:800 clamp(11px,1.5vw,15px)/1.3 ui-monospace,Menlo,monospace;\n text-transform:uppercase;margin:0 0 .55em;text-shadow:0 1px 4px #0b050d\n}\n[data-boarding] .arc-sheet .arcade-transfer-title{\n color:#fff4db;text-transform:uppercase;overflow-wrap:anywhere;\n margin:0;font:900 clamp(29px,5.5vw,54px)/1 \"Avenir Next Condensed\",\"Arial Narrow\",\"Helvetica Neue\",Arial,sans-serif;\n transform:skew(-8deg);letter-spacing:-.024em;text-shadow:0 2px 8px #09040b99\n}\n[data-boarding] .arc-body{padding:0 clamp(17px,3vw,34px) clamp(14px,3vw,27px)}\n[data-boarding] .arc-readout{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:5px 13px}\n[data-boarding] .arc-sheet .arcade-transfer-message{\n margin:0;font:600 clamp(14px,1.7vw,18px)/1.32 -apple-system,BlinkMacSystemFont,\"Helvetica Neue\",Arial,sans-serif;\n color:#eee3d5;font-variant-numeric:tabular-nums\n}\n[data-boarding] .arc-figure{font:750 clamp(12px,1.5vw,16px)/1.4 ui-monospace,Menlo,monospace;color:#ffe0ad;white-space:pre}\n[data-boarding] .arc-figure:empty{display:none}\n[data-boarding] .arc-sheet .arcade-transfer-meter{\n -webkit-appearance:none;appearance:none;display:block;box-sizing:border-box;margin:12px 0 0;padding:0;\n overflow:hidden;border:1px solid #fbd7ae4a;border-radius:4px;background:#433339;width:100%;height:13px;accent-color:#ffc273\n}\n[data-boarding] .arc-sheet .arcade-transfer-meter::-webkit-progress-bar{background:transparent}\n[data-boarding] .arc-sheet .arcade-transfer-meter::-webkit-progress-value{background:linear-gradient(90deg,#f99045,#ffd890)}\n[data-boarding] .arc-sheet .arcade-transfer-meter::-moz-progress-bar{background:linear-gradient(90deg,#f99045,#ffd890)}\n[data-boarding] .arc-sheet .arcade-transfer-meter:indeterminate{\n background:linear-gradient(110deg,transparent 25%,#ffba68 50%,transparent 75%) #433339;\n background-size:155% 100%;background-position:50% 0\n}\n@media(prefers-reduced-motion:no-preference){\n [data-boarding] .arcade-transfer-meter:indeterminate{animation:arcade-sweep 1.45s ease-in-out infinite alternate}\n}\n@keyframes arcade-sweep{0%{background-position:160% 0}100%{background-position:-60% 0}}\n[data-boarding] .arc-sheet .arcade-transfer-actions{\n display:flex;justify-content:flex-end;gap:12px;padding:0;border:0;margin:clamp(14px,3dvh,26px) 0 0\n}\n[data-boarding] .arc-sheet .arcade-transfer-actions button{\n position:static;appearance:none;padding:0 22px;margin:0;min-height:46px;max-width:100%;min-width:90px;\n font:700 16px/1.25 -apple-system,BlinkMacSystemFont,\"Helvetica Neue\",Arial,sans-serif;\n border:1px solid #ffe0ad73;background:#251b20;color:#ffecd2;\n border-radius:7px;cursor:pointer;box-shadow:none;letter-spacing:0;text-transform:none;touch-action:manipulation\n}\n[data-boarding] .arc-sheet .arcade-transfer-actions button+button{background:#ffc273;color:#251417}\n[data-boarding] .arc-sheet .arcade-transfer-actions button:focus-visible{outline:3px solid #96f4de;outline-offset:3px}\n@media(max-height:400px){\n [data-boarding] .arc-scene{padding:14px 20px;min-height:80px}\n [data-boarding] .arc-sheet .arcade-transfer-title{font-size:29px}\n [data-boarding] .arc-sheet .arcade-transfer-actions{margin-top:12px}\n}\n@media(forced-colors:active){\n [data-boarding] .arc-sheet .arcade-transfer-meter{appearance:auto}\n}";document.head.append(style)
  }
  root.dataset.boarding='true'
  root.setAttribute('aria-labelledby',heading)
  root.innerHTML='<div class="arc-sheet"><div class="arc-scene"><img alt="" draggable="false" hidden><div class="arc-series"></div><h2 class="arcade-transfer-title"></h2></div><div class="arc-body"><div class="arc-readout"><p class="arcade-transfer-message" role="status" aria-live="polite"></p><span class="arc-figure" aria-hidden="true"></span></div><progress class="arcade-transfer-meter" aria-label="Loading"></progress><div class="arcade-transfer-actions"><button type="button"></button></div></div></div>'
  const get=sel=>root.querySelector(sel)
  const title=get('h2'), image=get('img'), message=get('p'), meter=get('progress'), figure=get('.arc-figure')
  title.id=heading
  title.textContent=name
  get('.arc-series').textContent=series||'Family Arcade'
  if(typeof art==='string'&&art.startsWith('data:image/webp;base64,')){
    image.src=art
    image.hidden=false
  }
  const cancel=get('button')
  cancel.textContent=action
  const again=retry?document.createElement('button'):null
  if(again){again.type='button';again.hidden=true;again.textContent='Retry';cancel.after(again)}
  function set(label,bytes,total,detail='') {
    const known=Number.isFinite(total)&&total>0&&Number.isFinite(bytes)
    if(message.textContent!==label)message.textContent=label
    if(meter.getAttribute('aria-label')!==label)meter.setAttribute('aria-label',label)
    meter.hidden=false
    if(known){
      meter.max=total
      meter.value=Math.min(total,Math.max(0,bytes))
      const percent=Math.floor(meter.value/total*100)
      figure.textContent=(detail?detail+'  ·  ':'')+percent+'%'
    }else{
      meter.removeAttribute('value')
      figure.textContent=''
    }
  }
  function clear(){
    meter.hidden=true
    figure.textContent=''
  }
  return {message,meter,again,cancel,set,clear}
}
  function interactiveLoad(work, saving=false, title='Opening game files', details){
    if(activeLoad)return Promise.resolve(false);
    const dialog=document.createElement('dialog'),previous=document.activeElement;
    dialog.className='arcade-transfer-dialog';
    const ui=boarding(dialog,details||{name:saving?'Save for offline play':title});
    const {message,meter,cancel,again}=ui;
    document.body.append(dialog);dialog.showModal();cancel.focus();
    const controller=new AbortController();activeLoad=controller;
    const tag=crypto.randomUUID();
    let pushed=false;
    try{history.pushState({...history.state,arcadeLoad:tag},'');pushed=true;}catch{}
    return new Promise(resolve=>{
      let ended=false;
      const finish=ok=>{
        if(ended)return;ended=true;controller.abort();
        removeEventListener('popstate',back);
        function close(){
          clearTimeout(fallback);removeEventListener('popstate',close);
          activeLoad=null;dialog.close();dialog.remove();
          if(previous?.isConnected)previous.focus({preventScroll:true});
          resolve(ok);
        }
        let fallback;
        if(pushed&&history.state?.arcadeLoad===tag){
          addEventListener('popstate',close,{once:true});
          fallback=setTimeout(close,800);history.back();
        }else close();
      };
      const back=()=>finish(false);
      addEventListener('popstate',back);
      dialog.addEventListener('keydown',e=>{
        e.stopPropagation();
        if(e.key==='Escape'){e.preventDefault();finish(false);}
      });
      cancel.onclick=()=>finish(false);
      dialog.oncancel=e=>{e.preventDefault();finish(false);};
      async function run(){
        again.hidden=true;ui.set(saving?'Checking saved game files':'Checking this device');
        try{
          const result=await work(controller.signal,(bytes,total,phase)=>{
            if(ended)return;
            if(!Number.isFinite(total)){ui.set(phase||'Preparing game');return}
            const summary=sizeText(bytes)+' of '+sizeText(total);
            ui.set(phase||'Reading files',bytes,total,summary);
          });
          if(ended)return;
          if(saving){ui.clear();message.textContent='Ready to play offline';cancel.textContent='Done';cancel.onclick=()=>finish(true);}
          else if(result){result();finish(true);}
          else finish(true);
        }catch(error){
          if(ended)return;ui.clear();
          message.textContent=error.message==='storage'?'This device could not save the full game. Check available storage or reopen the invitation in Safari.':error.message==='damage'?'The file could not be verified. Retry to get a fresh copy.':'The transfer was interrupted. Check your connection and retry.';
          again.hidden=false;again.focus();
        }
      }
      again.onclick=run;run();
    });
  }
  function installLoader(){
    window.__arcadePart=(index,apply,title,details)=>{
      if(!Number.isInteger(index)||!release.parts[index]||typeof apply!=='function')return Promise.resolve(false);
      return interactiveLoad(async(signal,update)=>{
        const value=await openPart(release.parts[index],signal,false,update);
        return ()=>apply(value);
      },false,title,details||{name:index===2?'Space Cowboy':index===1?'Mad M.A.K.s':title,series:index===2?'Quick Flight':'Family Arcade'});
    };
    // One cancellable progress sheet for a single mission. Validate and
    // inflate one part at a time to keep the peak on iPad bounded. There is
    // no in-memory archive of previously visited levels.
    window.__arcadeGroup=(indices,apply,title,details)=>{
      if(!Array.isArray(indices)||indices.length<1||indices.length>4||
        new Set(indices).size!==indices.length||typeof apply!=='function'||
        indices.some(i=>!Number.isInteger(i)||i<3||!release.parts[i]))return Promise.resolve(false);
      return interactiveLoad(async(signal,update)=>{
        const total=indices.reduce((n,i)=>n+release.parts[i].bytes,0);
        const values=[];
        let prior=0;
        for(const i of indices){
          const part=release.parts[i];
          signal.throwIfAborted();
          values.push(await openPart(part,signal,false,(n,all,label)=>update(prior+n,total,label)));
          prior+=part.bytes;
          update(prior,total,'Opening files');
        }
        return ()=>apply(values);
      },false,title,details);
    };

    window.__arcadeSaveOffline=()=>interactiveLoad(async(signal,update)=>{
      if(!keySaved||!cache)throw Error('storage');
      if(!(await shellSetup)){shellSetup=prepareOffline(cache).catch(()=>false);if(!(await shellSetup))throw Error('storage');}
      // The invitation was authenticated before entering. Recheck the actual
      // cached core, in case storage was evicted during play.
      const coreUrl=new URL(release.payload,base).href;
      let coreValid=false;
      try{const stored=await cache.match(coreUrl);if(stored){await readEnvelope(stored,release);coreValid=true;}}catch{}
      const required=coreValid?release.parts:[release,...release.parts];
      const total=required.reduce((a,p)=>a+p.bytes,0);
      let finished=0;
      for(const part of required){
        await openPart(part,signal,false,(n,all,phase)=>update(finished+n,total,phase));
        finished+=part.bytes;
      }
      signal.throwIfAborted();
      for(const part of [release,...release.parts])if(!(await cache.match(new URL(part.payload,base).href)))throw Error('storage');
      await cache.put(fullMarker,new Response('1'));
      if(!(await hasAll()))throw Error('storage');
      window.__arcadeOfflineReady=true;
    },true);
  }
  // Cabinet, glass and portrait placement in the painting's native pixel grid.
  const cabinetBounds = {
    kart: [77,350,247,585,114,450,185,130,50,347],
    moto: [336,350,235,585,366,451,180,130,657,347],
    fight: [576,271,295,664,614,400,221,190,329,268],
    airmail: [879,350,239,585,905,451,184,132,209,1000],
    sirocco: [1128,350,245,585,1153,452,190,136,482,1000]
  };
  function paintRoom(wall, scenes) {
    scenes={...scenes,room:rowArt};
    const painting = wall.querySelector('.room-painting');
    if(painting.getAttribute('src')!==scenes.room)painting.src = scenes.room;
    wall.style.setProperty('--room-image','url("'+scenes.room+'")');
    for (const machine of wall.querySelectorAll('.arcade-cabinet,.cabinet-choice')) {
      const key = machine.dataset.cabinet || machine.dataset.screen;
      if (key === 'airmail' && !machine.querySelector('.cabinet-work-sign')) {
        const sign = document.createElement('span');
        sign.className = 'cabinet-work-sign';
        sign.textContent = 'UNDER CONSTRUCTION';
        if (machine.dataset.cabinet) {
          sign.id = 'cabinet-work-' + key;
          machine.setAttribute('aria-describedby', sign.id);
        }
        machine.classList.add('in-construction');
        machine.append(sign);
      }
      const [x,y,w,h,sx,sy,sw,sh,mx,my] = cabinetBounds[key];
      const ratios = {
        left:x/1448, top:y/1086, width:w/1448, height:h/1086,
        focusX:((sx+sw/2-x)/w), focusY:((sy+sh/2-y)/h),
        'mobile-left':mx/940, 'mobile-top':my/1500, 'mobile-w':w/940, 'mobile-h':h/1500,
        'crop-x':x/(1448-w), 'crop-y':y/(1086-h), 'crop-w':1448/w, 'crop-h':1086/h
      };
      for (const [name,ratio] of Object.entries(ratios)) machine.style.setProperty('--'+name,ratio*100+'%');
    
    }
  }

  async function openArcade(fromBlack = false) {
    doorState('entering', '');
    audio.scene('silent');
    audio.cue('door');
    if (!requestedEntry && !reducedMotion.matches) {
      const room = entryShot.querySelector('.arcade-room');
      const images = [...room.querySelectorAll('img')];
      const available = await Promise.race([
        Promise.all(images.map(image => image.decode())).then(() => true, () => false),
        delay(450)
      ]);
      if (available) {
        entryShot.hidden = false;
        if (!fromBlack) entryShot.getBoundingClientRect();
        entryShot.classList.add('is-entering');
        studioCard.hidden = true;
        if (fromBlack) room.getBoundingClientRect();
        else await delay(400);
        room.classList.add('is-visible');
        audio.cue('power');
        await delay(850);
      }
    }
    await enter(scenes);
  }

  // Invoke only the cabinet's real pause and its known Resume action. Never
  // guess from button order or use the similarly named restart or retry actions.
  function recoveryKey(doc,label,clearInputs){
    const win=doc.defaultView;
    const key=doc.createElement('button');
    key.type='button';key.id='arcade-unstick';key.title='Unstick controls · Quick pause and resume';
    key.setAttribute('aria-label','Unstick controls without restarting '+label);
    key.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"><path d="M4 5v6h6M4 11a8.1 8.1 0 1 1 2.4 7.2"/><path d="m5 13 5 5 10-12"/></svg><span>Unstick</span>`;
    const flash=key.querySelector('span');
    const css=doc.createElement('style');
    css.textContent=`
    #arcade-unstick#arcade-unstick{box-sizing:border-box;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;flex-shrink:0;min-width:48px;min-height:44px;width:60px;height:46px;margin:0;padding:2px 3px;appearance:none;touch-action:none;-webkit-touch-callout:none;pointer-events:auto;user-select:none;cursor:pointer;color:#e5f9fc;background:linear-gradient(#293e50f7,#0a1928f2);border:1px solid #8bd1e2aa;border-radius:10px;box-shadow:inset 0 1px 2px #efffff40,inset 0 -3px 3px #0003,0 3px 1px #020811ac;outline-offset:3px;font:850 10px/1 system-ui,sans-serif;text-transform:uppercase;text-shadow:none;letter-spacing:.02em}
    #arcade-unstick#arcade-unstick[hidden]{display:none}
    #arcade-unstick svg{display:block;width:22px;height:22px;color:#83f6e6;pointer-events:none}
    #arcade-unstick :is(svg,span){pointer-events:none}
    #arcade-unstick[data-reset] svg path:first-child,#arcade-unstick:not([data-reset]) svg path:last-child{display:none}
    #arcade-unstick#arcade-unstick:active,#arcade-unstick#arcade-unstick[data-reset]{color:#102730;background:#9dffed}
    #arcade-unstick#arcade-unstick:is(:active,[data-reset]) svg{color:inherit}
    #arcade-unstick#arcade-unstick:focus-visible{outline:3px solid #ffe08d}
    `;
    doc.head.append(css);
    let active=null,resetTimer,skipClickUntil=0;
    function recover(){
      if(doc.hidden||key.closest('[hidden],[inert]')||!key.getClientRects().length)return;
      if(!clearInputs())return;
      key.dataset.reset='true';flash.textContent='Ready';
      win.clearTimeout(resetTimer);
      resetTimer=win.setTimeout(()=>{delete key.dataset.reset;flash.textContent='Unstick'},1100);
    }
    // iPad may omit a compatibility click during a second simultaneous touch.
    // Commit on release over the key and reject the follow-up synthetic click.
    key.addEventListener('pointerdown',event=>{
      if(event.button>0)return;
      active=event.pointerId;event.preventDefault();event.stopPropagation();
      try{key.setPointerCapture(active)}catch{}
    });
    key.addEventListener('pointerup',event=>{
      if(event.pointerId!==active)return;
      active=null;event.preventDefault();event.stopPropagation();
      skipClickUntil=win.performance.now()+650;
      if(!key.contains(doc.elementFromPoint(event.clientX,event.clientY)))return;
      // Several missions raise a transition curtain outside the flight frame.
      // Let the finger lift first. Otherwise Chrome clicks that new curtain,
      // blurs the cockpit and automatically pauses it again.
      if(key.hasAttribute('data-cockpit')&&event.pointerType==='touch'){
        win.requestAnimationFrame(recover);
      }else recover();
    });
    for(const type of ['pointercancel','lostpointercapture'])key.addEventListener(type,e=>{if(active===e.pointerId)active=null});
    key.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      if(!e.detail||win.performance.now()>skipClickUntil)recover();
    });
    return key;
  }
  function bindRaceRecovery(doc){
    const controls=doc.getElementById('controls');
    const farm=doc.defaultView.frameElement?.id==='farm';
    if((!controls&&!farm)||doc.getElementById('arcade-unstick'))return;
    const css=doc.createElement('style');
    css.textContent=`
      #controls:not(.shared) #arcade-unstick{margin-right:3px}
      #controls.shared #arcade-unstick{position:absolute;left:max(100% + 8px,50% + 28vw);top:0;z-index:2}
      @media(min-width:621px) and (max-width:900px){
        #views:not(.duo) .raceStrip{left:min(50%,76% - 225px)}
      }
      @media(min-width:700px){
        body #controls.shared #routeHint:not(:empty){left:auto;right:calc(100% + 12px);max-width:calc(50vw - 151px)}
      }
      body:not([data-mode=run]):not([data-mode=count]) #controls #arcade-unstick#arcade-unstick{display:none}
      #ui>#arcade-unstick#arcade-unstick{position:absolute;z-index:4;right:max(70px,calc(env(safe-area-inset-right) + 56px));top:max(12px,env(safe-area-inset-top))}
      #ui>#pause[inert]~#arcade-unstick#arcade-unstick,#ui:has(.shade)>#arcade-unstick#arcade-unstick{display:none}
       #ui>#hud.split~#arcade-unstick#arcade-unstick{right:15%;top:max(6px,env(safe-area-inset-top))}
      @media(max-width:840px){
        #controls:not(.shared) :is(#tc,#pause){padding-inline:6px}
        body #arcade-unstick#arcade-unstick{width:52px;font-size:9px}
      }
      @media(max-width:385px){
        #controls.shared #arcade-unstick{left:auto;right:0;top:50px}
      }
      @media(max-width:620px){#ui>#hud:not(.split)~#arcade-unstick#arcade-unstick{top:74px}}
    `;
    doc.head.append(css);
    function resumeRace(){
      const pause=doc.getElementById('pause');
      if(!pause||pause.disabled||pause.closest('[inert],[hidden]')||!pause.getClientRects().length)return false;
      if(!farm&&!['run','count'].includes(doc.body.dataset.mode))return false;
      pause.click();
      const panel=doc.querySelector(farm?'.shade .farmSheet[data-view="pause"]':'#shade:not([hidden]) #dialog[data-view="pause"]');
      const resume=panel&&[...panel.querySelectorAll(farm?'#resume':'.actions button')].find(b=>b.textContent.trim()==='Resume');
      if(!resume||resume.disabled||resume.closest('[inert],[hidden]'))return false;
      resume.click();
      return farm?!pause.inert:['run','count'].includes(doc.body.dataset.mode);
    }
    const key=recoveryKey(doc,'the race',resumeRace);
    if(!farm){controls.prepend(key);return}
    // Spaceship Kansas replaces the contents of #ui at the starting line.
    const ui=doc.getElementById('ui');
    if(!ui)return;
    const mount=()=>{
      const pause=ui.querySelector(':scope>#pause');
      if(pause&&!key.isConnected)pause.after(key);
    };
    mount();
    new MutationObserver(mount).observe(ui,{childList:true});
  }


  // Only live campaign pages. The three developer routes, hangar and deck have
  // their own input policies. Bind to the actual mission frame, never its menu.
  function bindFlightRecovery(doc,frame){
    const id=frame.dataset.flight;
    const routes=['wing','rescue','hopper','ice','rogue','monsoon','ride','kings','roswell','fare','hanbay','dawn','iron','hoard','pickaxe'];
    if(!routes.includes(id)||doc.getElementById('arcade-unstick'))return;
    const win=doc.defaultView,el=name=>doc.getElementById(name);
    const resumeId=id==='monsoon'?'go':id==='ride'?'start':id==='iron'||id==='pickaxe'?'launch':'resume';
    const pause=el('pause'),resume=el(resumeId);
    if(!win||!pause||!resume)return;
    const city=id==='fare'||id==='dawn',classic=routes.indexOf(id)<5;
    const visible=b=>!!b&&!b.closest('[hidden],[inert]')&&b.getClientRects().length>0&&win.getComputedStyle(b).visibility==='visible';
    const available=()=>!doc.hidden&&!pause.disabled&&visible(pause)&&!visible(resume)&&!visible(el('choice'))&&
      (!classic||!visible(el('overlay')))&&(!city||doc.body.dataset.screen==='flight')&&
      (id!=='hoard'||doc.body.dataset.screen==='flight'&&!visible(el('skip')))&&
      (id!=='iron'&&id!=='pickaxe'||doc.body.dataset.screen==='playing')&&(id!=='hanbay'||doc.body.dataset.screen==='flight')&&(id!=='roswell'||doc.body.dataset.screen==='play');
    function recover(){
      if(!available()||frame.contentDocument!==doc)return false;
      // Each mission owns the original joystick, its clock and its soundtrack.
      // Let its pause release those, plus explicitly neutralize the slotted throttle
      // before a synchronous resume can re-show the controls to their observer.
      pause.click();
      if(doc.hidden||!visible(resume)||resume.disabled||
         !/^resume(?:\s*[▸▶›»])?$/i.test(resume.textContent.trim()))return false;
      win.FlightPanel?.clear?.();
      resume.click();
      return true;
    }
    const key=recoveryKey(doc,'the flight',recover);
    key.addEventListener('touchend',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
    key.hidden=true;key.dataset.cockpit=id;
    const css=doc.createElement('style');
    css.textContent=`
      html body #arcade-unstick#arcade-unstick[data-cockpit]{
        position:fixed;z-index:85;inset:auto;display:flex;transform:none;width:56px;height:46px;
        color:white;background:linear-gradient(125deg,#11161bbb,#080d1270);
        box-shadow:0 1px 3px #0004,inset 0 0 0 2px #0002;
        text-shadow:0 1px 3px #000;border:1px solid #ffffff9e;border-radius:7px;
        font:750 9px/1 system-ui,sans-serif;letter-spacing:.035em}
      html body #arcade-unstick#arcade-unstick[data-cockpit][hidden]{display:none}
      html body #arcade-unstick[data-cockpit] svg{color:inherit;margin:0;stroke:currentColor;fill:none}
      html body #arcade-unstick[data-cockpit] span{display:block;font:inherit;letter-spacing:inherit;color:inherit}
      html body #arcade-unstick#arcade-unstick[data-cockpit]:is(:active,[data-reset]){
        color:#101419;background:#ffffffed;text-shadow:none}
      @media(max-width:680px){html body #arcade-unstick#arcade-unstick[data-cockpit]{width:48px;font-size:8px}}
    `;
    doc.head.append(css);doc.body.append(key);
    const anchor=el(classic?'telemetry':id==='hanbay'?'rank':id==='ride'?'tools':(id==='kings'||id==='hoard')?'sound':id==='iron'||id==='pickaxe'?'audio':'pause');
    function place(){
      if(!frame.isConnected||!key.isConnected)return;
      const enabled=available();
      if(key.hidden===enabled)key.hidden=!enabled;
      if(!enabled)return;
      const rect=pause.getBoundingClientRect(),w=win.innerWidth,h=win.innerHeight;
      const box=visible(anchor)?anchor.getBoundingClientRect():rect;
      let top=Math.max(6,Math.round(box.top+(box.height-46)/2));
      let right=Math.round(w-box.left)+9;
      // City scores and the Vietnam radar are painted on a canvas. Reserve
      // their real scaled footprint as well as the native DOM buttons.
      if(id==='wing'){
        const scale=Math.max(h<540?.74:.8,Math.min(w/957,h/753,1.38));
        top=Math.max(11,Math.round(Math.min(29,h*.028)));
        right=Math.ceil(Math.max(11,Math.min(36,w*.022))+(w<620?100:138)*scale+64);
      }
      if(city)right=Math.ceil(195*Math.max(.56,Math.min(w/1133,h/760,1.7)))+9;
      if(id==='monsoon')right=Math.ceil(Math.min(w*.29,Math.min(w,h)*.30+22));
      if(id==='roswell')right=Math.ceil(w-rect.left+Math.max(143,w*.14));
      if(right+60>w*.40&&id!=='kings'&&id!=='hoard'&&id!=='monsoon'){
        top=Math.ceil(rect.bottom)+10+(classic?22:0);
        right=Math.max(24,Math.round(w-rect.right)+8);
      }
      key.style.right=right+'px';key.style.top=top+'px';
    }
    // Watch layout changes only, never the simulation or every rendered frame.
    const observer=new win.MutationObserver(place);
    const boxes=new Set([doc.body,pause,resume,anchor,el('choice'),el('overlay'),el('cover'),el('curtain'),el('skip')]);
    for(let node=pause.parentElement;node&&node!==doc.body;node=node.parentElement)boxes.add(node);
    for(const node of boxes)if(node)observer.observe(node,{attributes:true,attributeFilter:['hidden','inert','disabled','data-screen','data-phase']});
    if(win.ResizeObserver){
      const resize=new win.ResizeObserver(place);
      resize.observe(pause);
      if(anchor&&anchor!==pause)resize.observe(anchor);
    }
    win.addEventListener('resize',place);
    doc.addEventListener('visibilitychange',place);
    place();
  }

  // The original family save, settings, unlock and CupModeAssets loader stay in the parent.
  // This handler replaces just the racing dispatch. Its payload is authenticated as part 1.
  function installMaks(){
    const entry=document.getElementById('race-entry');
    if(!entry)throw Error('Kart cabinet missing');
    entry.setAttribute('aria-label','Mad M.A.K.s');
    entry.querySelectorAll('strong,b,span').forEach(el=>{if(el.textContent.trim()==='Kart Racing')el.textContent='Mad M.A.K.s'});
    const lobby=document.getElementById('lobby');
    let active=false;
    entry.addEventListener('click',async e=>{
      e.preventDefault();e.stopImmediatePropagation();
      if(active)return;
      active=true;
      if(!window.CupModeAssets.ready('race')&&!await window.CupModeAssets.prepare('race')){active=false;return}
      const stage=document.createElement('section');
      stage.id='mad-maks-screen';
      stage.style.cssText='position:fixed;inset:0;z-index:2900;background:#091a23;color:#fff3cf;display:grid;place-items:center;isolation:isolate';
      const frame=document.createElement('iframe');
      frame.title='Mad M.A.K.s';frame.allow='autoplay; fullscreen';
      frame.style.cssText='display:block;position:absolute;inset:0;width:100%;height:100%;border:0;';
      const shade=document.createElement('section');
      const board=boarding(shade,{name:'Mad M.A.K.s',action:'Back to arcade',retry:false,heading:'kart-load-title'});
      const back=board.cancel;board.set('Preparing the garage');
      let raceURL;
      const releaseRace=()=>{if(raceURL){URL.revokeObjectURL(raceURL);raceURL=null}};
      const exit=()=>{
        if(!active)return;
        active=false;window.removeEventListener('message',onMessage);
        stage.remove();releaseRace();lobby.hidden=false;entry.focus({preventScroll:true});
      };
      function onMessage(e){if(e.source===frame.contentWindow&&e.origin===location.origin&&e.data==='mad-maks:arcade')exit()}
      back.onclick=exit;window.addEventListener('message',onMessage);
      stage.append(shade);document.body.append(stage);lobby.hidden=true;
      try{
        async function openTrack(packed){
          if(typeof packed!=='string')throw Error('Missing race');
          let bytes;
          if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(packed);
          else{
            const size=packed.length/4*3-(packed.endsWith('==')?2:packed.endsWith('=')?1:0);
            bytes=new Uint8Array(size);
            for(let i=0,j=0;i<packed.length;i+=65536){
              const piece=atob(packed.slice(i,i+65536));
              for(let p=0;p<piece.length;p++)bytes[j++]=piece.charCodeAt(p);
            }
          }
          const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
          const game=await new Response(stream,{headers:{'Content-Type':'text/html;charset=utf-8'}}).blob();
          const head=await game.slice(0,4096).text();
          if(!head.startsWith('<!doctype html>')||!head.includes('<title>Mad M.A.K.s'))throw Error('Invalid race');
          return game;
        }
        const file=await openTrack(window.raceSceneryArt?.madMaksGzip);
        if(!stage.isConnected)return;
        raceURL=URL.createObjectURL(file);
        frame.addEventListener('load',()=>{
          if(!frame.contentDocument?.getElementById('start'))return;
          shade.remove();frame.focus({preventScroll:true});
        });
        frame.src=raceURL;stage.prepend(frame);
      }catch(error){board.clear();board.message.textContent='Unable to open Mad M.A.K.s. Return to the arcade to retry.'}
    },true);
  }

  // All built courses travel with this edition. Expose access on the garage's
  // normal read path, including the Moonshot bike, without purchasing anything
  // or manufacturing credits, wins, fastest laps, bikes or part receipts.
  function openMotoCourses(){
    const service=window.CupMotoWallet;
    if(!service || typeof service.open!=='function'||!Array.isArray(service.tracks))return;
    const views=new WeakMap();
    window.CupMotoWallet=Object.freeze({...service,open(...args){
      const account=service.open(...args);
      if(!views.has(account)) views.set(account,Object.freeze({
        ...account,
        family(){return {...account.family(),owned:[...service.tracks]}},
        buy(id,key){return service.tracks.includes(key)?false:account.buy(id,key)},
        get persistent(){return account.persistent}
      }));
      return views.get(account);
    }});
  }


  async function enter(scenes) {
    if (gameHtml === null) return;
    const html = gameHtml.replace("Opening kart racing","Opening Mad M.A.K.s");
    const cabinetUI = document.querySelector('#arcade-room-ui').content.cloneNode(true);
    const appSettings = [
      'meta[name="referrer"]', 'meta[name="robots"]',
      'meta[name="apple-mobile-web-app-capable"]', 'meta[name="apple-mobile-web-app-title"]',
      'meta[name="private-arcade-build"]', 'meta[name="private-arcade-build-time"]', 'link[rel="canonical"]', 'link[rel="manifest"]',
      'link[rel="apple-touch-icon"]', 'link[rel="icon"]', 'style#arcade-menu-font'
    ].flatMap(selector => {
      const element = document.head.querySelector(selector);
      return element ? [[selector, element.cloneNode(true)]] : [];
    });
    // Run the original document at the current top-level origin. All game
    // scripts, local saves, user gestures, fullscreen and reload keep their semantics.
    gameHtml = null;
    document.open();
    installLoader();
    document.write(html);
    document.close();
    for (const [selector, setting] of appSettings) {
      const previous = document.head.querySelector(selector);
      if (previous) previous.replaceWith(setting);
      else document.head.append(setting);
    }
    openMotoCourses();
    installMaks();
    if (!requestedEntry || requestedEntry==='2' || requestedEntry==='3') {
      bindArcadeAudio();
      installCabinetRoom(cabinetUI,scenes);
    }
    if (requestedEntry === '2' || requestedEntry === '3') {
      document.querySelector('[data-cabinet="kart"]')?.click();
    } else if(requestedEntry === '4') {
      document.querySelector('[data-arcade-entry="4"]')?.click();
    } else if(requestedEntry === '5') {
      document.querySelector('[data-arcade-entry="5"]')?.click();
      document.querySelector('[data-stop="6"]')?.click();
      document.querySelector('[data-stage-pick="6"]')?.click();
    } else if(requestedEntry === '6' || requestedEntry === '7') {
      document.querySelector('[data-arcade-entry="'+requestedEntry+'"]')?.click();
    }
  }

  // Keep the arcade controls in the host. Each cartridge still owns its save,
  // pause and shutdown handlers. Never put an exit over live game controls.
  function installMenuNavigation({room, lobby, home, back, scrim, roomHelp, isRoom, isMoto}) {
    const panel = scrim.querySelector('#dialog');
    const style = (doc, css) => {
      const sheet = doc.createElement('style');
      sheet.textContent = css;
      doc.head.append(sheet);
    };
    const keyStyle = `
      button.arcade-key, #dialog button.arcade-key, #moto-screen button.arcade-key {
        display:inline-flex; align-items:center; justify-content:center; gap:7px;
        box-sizing:border-box; min-width:94px; min-height:44px; height:auto;
        padding:7px 11px; flex:0 0 auto; margin:0; white-space:nowrap;
        background:linear-gradient(#213956,#0d1f35); color:#fff2bc;
        border:1px solid #89bcca; border-radius:6px;
        box-shadow:inset 0 2px #ffffff1c,0 2px 0 #041426;
        font:850 14px/1 system-ui,sans-serif; letter-spacing:.035em;
        text-transform:uppercase; cursor:pointer
      }
      button.arcade-key:focus-visible {outline:3px solid #ffcf50;outline-offset:2px}
      button.arcade-key:active {transform:translateY(1px)}
      button.arcade-key svg {width:17px;height:21px;flex:none;fill:none;stroke:#83f4df;stroke-width:1.7}
      .arcade-confirm {max-width:min(360px,80vw); border:2px solid #74e8e1; border-radius:10px;
        padding:22px; font:16px/1.4 system-ui; background:#112341; color:#fff}
      .arcade-confirm::backdrop {background:#040e22c9}
      .arcade-confirm button {min-height:46px; padding:8px 14px; border-radius:5px; background:#283e61;color:white;
        border:1px solid #91b9dc;font:bold 16px system-ui}
      .arcade-confirm button:first-of-type {background:#ffda68;color:#111e36;margin-right:10px}
      @media(max-width:620px){button.arcade-key,#dialog button.arcade-key,#moto-screen button.arcade-key{min-width:72px;font-size:12px;padding:6px;gap:4px}button.arcade-key svg{width:13px}}
    `;
    function decorate(button) {
      button.classList.add('arcade-key');
      button.setAttribute('aria-label','Arcade');
      button.innerHTML='<svg aria-hidden="true" viewBox="0 0 18 22"><path d="M3 2h12l-1 10 2 3v5H2v-5l2-3zM3 6h12M4 12h10M2 15h14M8 18h2"/></svg>ARCADE';
      return button;
    }
    function key(doc, leave) {
      const button = decorate(doc.createElement('button'));
      button.type = 'button';
      button.addEventListener('click', e => {e.stopPropagation();leave()});
      return button;
    }
    function confirmExit(doc, action, label, description) {
      const prompt=doc.createElement('dialog');
      prompt.className='arcade-confirm';
      prompt.setAttribute('aria-label', label);
      prompt.innerHTML='<strong></strong><p></p><button autofocus>Stay here</button><button></button>';
      prompt.firstChild.textContent=label;
      prompt.querySelector('p').textContent=description;
      prompt.lastChild.textContent='Leave';
      prompt.querySelector('button').onclick=()=>prompt.close();
      prompt.lastChild.onclick=()=>{prompt.close();action()};
      prompt.onclose=()=>prompt.remove();
      prompt.addEventListener('keydown',e=>e.stopPropagation());
      doc.body.append(prompt);
      prompt.showModal();
    }
    style(document,keyStyle+`
      #dialog #dialog-title:has(.arcade-key) {display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding-right:48px}
      #dialog #dialog-title .arcade-key {margin-right:2px}
      #dialog[data-screen=help] .help-panel {padding-bottom:20px}
      #dialog[data-screen=help] .help-panel .help-rule {padding-block:9px}
      #dialog[data-screen=help] .help-panel[hidden] {display:none}
      #dialog .help-rule p {font-size:clamp(14px,1.55vw,17px)}
      #dialog .help-rule strong {font-size:clamp(16px,1.8vw,19px)}
      #dialog[data-screen=help] .help-panel .help-lead {font-size:clamp(15px,1.6vw,18px)}
      .arcade-confirm strong {font-size:21px;color:#ffe693}
      #dialog .help-rule strong {color:#89f7ea}
      #dialog .help-rule p {line-height:1.4}
      #dialog[data-screen=settings] .game-update-row small {letter-spacing:.06em}
      #lobby .topbar>.arcade-key {order:-1;margin-right:8px}
      #splash-crt #lobby .topbar .top-actions {margin-left:auto}
      #dialog[data-screen=stages]>.stage-screenshot {width:100%;max-height:46svh;object-fit:contain}
      @media(max-width:700px){#splash-crt #lobby .topbar:has(>.arcade-key) .brand {display:none}}
      #splash-crt .splash-home .splash-home-back.arcade-key {color:#fff2bc}
      #moto-screen .moto-course-picker>div {grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:5px}
      #moto-screen .moto-course-picker button[data-moto-course] {padding:5px 7px;min-height:50px;white-space:normal}
      #moto-screen .moto-course-picker button[data-moto-course] strong {font-size:clamp(14px,1.55vw,19px);line-height:1.05;white-space:normal}
      #moto-screen .moto-course-picker button[data-moto-course] small {font-size:11px;letter-spacing:.02em;line-height:1.15}
      #moto-screen .moto-course-picker [data-locked] small {color:#ffda85}
      #moto-screen .moto-shop header {flex-wrap:wrap;gap:8px}
      @media(max-width:700px){#moto-screen .moto-course-picker>div{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
    `);
    decorate(back);
    const bar=back.closest('.topbar');
    if(bar)bar.prepend(back);
    decorate(home.querySelector('.splash-home-back'));
    style(document,'.arcade-key[hidden]{display:none!important}');
    const levelInfo=lobby.querySelector('#level-info');
    if(levelInfo)levelInfo.textContent='Preview level';
    const inMatch=()=>!document.querySelector('#arena').hidden;
    const motoExit=()=>document.querySelector('#moto-screen [data-moto-action="exit"]')?.click();
    function leaveMenu(){
      if(isRoom()){panel.querySelector('[data-act=close]')?.click();return}
      if(isMoto()){
        panel.querySelector('[data-act=close]')?.click();
        motoExit();
        return;
      }
      // Use the same teardown as the scoreboard, including Cup and story state.
      const leave=()=>{
        const action=document.createElement('button');
        action.hidden=true;
        action.dataset.act='arcade';
        panel.append(action);
        action.click();
        action.remove();
      };
      if(inMatch() && panel.dataset.screen!=='result' && !panel.querySelector('[data-stage-pick]')){
        confirmExit(document,leave,'Return to the arcade?', 'This round will end.');return;
      }
      leave();
    }
    function easyFirst(parent, selector){
      const chips=Array.from(parent.querySelectorAll(selector));
      if(chips.length===4 && chips[0].matches('[data-difficulty=hard],[data-moto-level=hard],[data-moto-difficulty=hard]')){
        const host=chips[0].parentElement;
        for(const chip of chips.reverse())host.append(chip);
      }
    }
    function updatePanel(){
      if(scrim.hidden)return;
      const heading=panel.querySelector('#dialog-title');
      if(!heading||heading.dataset.navReady)return;
      heading.dataset.navReady='true';
      const screen=panel.dataset.screen;
      const close=panel.querySelector('[data-act=close]');
      if(close && /^(×|✕|x|close)$/i.test(close.textContent.trim())){
        close.setAttribute('aria-label','Back');
        close.title='Back';
      }
      if(!panel.querySelector('[data-act=arcade]'))heading.prepend(key(document,leaveMenu));
      if(screen==='settings'){
        if(isRoom()||isMoto()){
          for(const el of panel.querySelectorAll('.settings-label,.setup-select,.side-switch,#bonus-option-hint,[data-act=journey]'))el.remove();
          panel.querySelector('[data-time]')?.closest('fieldset')?.remove();
        }
        if(isRoom()){
          panel.querySelector('[data-difficulty]')?.closest('fieldset')?.remove();
          panel.querySelector('#difficulty-hint')?.remove();
        }
        easyFirst(panel,'[data-difficulty],[data-moto-level]');
      }
      if(screen==='help'){
        const kart=panel.querySelector('#help-panel-race');
        if(kart && room.querySelector('[data-cabinet=kart][aria-label*="M.A.K"]'))kart.innerHTML='<p class="help-lead">Mad M.A.K.s</p>'+
          '<div class="help-rule"><strong>1 · Choose a level</strong><p>Tap a track. The check mark shows where you’ll race.</p></div>'+
          '<div class="help-rule"><strong>2 · Get ready</strong><p>Choose one or two players. Tap the vehicle in your row, pick a kart and tap Use Vehicle. Then tap Start Race.</p></div>'+
          '<div class="help-rule"><strong>3 · Race</strong><p>Slide the wheel to steer. Hold Gas to go. Tap Jump at a ramp and Turbo on a straight.</p></div>';
        if(isRoom())panel.querySelectorAll('[data-act=cover],[data-act=character-gallery]').forEach(el=>el.remove());
        else roomHelp(false);
      }
      if(screen==='paused'){
        const change=panel.querySelector('[data-act=lobby]');
        if(change){
          change.textContent='Change fighters';
          change.addEventListener('click',function check(e){
            e.stopPropagation();
            confirmExit(document,()=>{change.removeEventListener('click',check);change.click()},'Change fighters?', 'This round will end.');
          });
        }
      }
      if(screen==='stages' && !panel.querySelector('[data-act=close].modal-btn') && lobby.classList.contains('choosing-level') && !inMatch()){
        // The lobby already shows the full grid. Show just this level's details and preview.
        panel.querySelector('.era-list')?.remove();
        const about=panel.querySelector('details');
        if(about)about.open=true;
        const pick=panel.querySelector('[data-stage-pick]');
        if(pick){
          const name=pick.querySelector('small')?.textContent || 'level';
          const src=window.stageScreens?.[Number(pick.dataset.stagePick)];
          if(src){
            const preview=document.createElement('img');
            preview.className='stage-screenshot';
            preview.src=src;
            preview.alt=name+' match preview';
            heading.after(preview);
            panel.querySelector('[data-shot]').textContent='Full screen';
            if(about)about.open=false;
          }
          pick.textContent='Use '+name;
        }
      }
    }
    new MutationObserver(updatePanel).observe(panel,{childList:true});
    function setupMoto(mount){
      const update=()=>{
        const exit=mount.querySelector('[data-moto-action=exit]');
        if(exit&&!exit.classList.contains('arcade-key'))decorate(exit);
        const garage=mount.querySelector('.moto-garage-head');
        if(garage&&!garage.dataset.navReady){
          garage.dataset.navReady='true';
          easyFirst(mount,'[data-moto-difficulty]');
          for(const tile of mount.querySelectorAll('[data-moto-course]')){
            if(/CR TO GO/i.test(tile.textContent)){
              tile.dataset.locked='true';
              const price=tile.querySelector('small');
              if(price)price.textContent='Locked · '+price.textContent.replace(/ to go/i,'');
            }
          }
        }
        for(const shop of mount.querySelectorAll('.moto-shop header:not([data-nav-ready])')){
          if(shop.parentElement.classList.contains('family-shop')){const info=shop.nextElementSibling;if(info?.tagName==='P'&&!info.hasAttribute('role'))info.textContent='All courses are open to every rider. Pick one to race.';}
          shop.dataset.navReady='true';
          shop.prepend(key(document,()=>{shop.closest('dialog')?.close();motoExit()}));
        }
      };
      update();
      const listener=new MutationObserver(update);
      listener.observe(mount,{childList:true,subtree:true});
      return ()=>listener.disconnect();
    }
    // Some cabinets load another self-contained game inside the first frame.
    // Work only inside same-origin, known cabinet documents. Load listeners
    // survive a cartridge change. Document listeners go away with the frame.
    function watchFrame(frame, mode, leave){
      const seen=new WeakSet();
      function onOpen(){
        const doc=frame.contentDocument;
        if(!doc?.body || seen.has(doc.body))return;
        seen.add(doc.body);
        if(mode==='kart')bindRaceRecovery(doc);
        style(doc,keyStyle+`
          .shopHead:has(.arcade-key), .tools:has(.arcade-key), .line-actions:has(.arcade-key) {flex-wrap:wrap;gap:6px}
          .shopHead:has(.arcade-key) .back {min-width:auto;padding-inline:10px}
          #q-help .arcade-key, [role=dialog]>.arcade-key {float:right;position:relative;z-index:3;margin:0 0 6px 10px}
          .sign .arcade-key {margin-inline-end:8px;order:-1}
          .bay-top>.arcade-key,.crew-picker header>.arcade-key {order:-1}
          .tools:has(#return) {max-width:94%;flex-wrap:wrap}
          #q-help .arcade-key {float:left;margin:0 12px 6px 0}
          .shade [role=dialog] #back {background:#ffce59;color:#191d24;min-height:44px;box-shadow:0 -5px 16px #08131bd9}
          #dialog:has(#dialogHeadline) {overflow-y:auto;max-height:90dvh}
          #shade #dialog .primary, [role=dialog] #back {position:sticky;bottom:0;z-index:4}
          @media(min-width:860px){ .tools:has(#return) {left:3%;right:3%;width:auto;box-sizing:border-box} .tools #return {margin-right:auto} }
          .crew-picker header:has(.arcade-key), .bay-top:has(.arcade-key) {gap:8px;flex-wrap:wrap}
          #q-help .arcade-key {margin-left:8px}
          @media(max-width:740px){ .sign:has(.arcade-key) svg {display:none} .sign .arcade-key {margin:0} }
          #instructions #q-pilot::before,#instructions #q-shop::before {display:block;color:#ffcd88;font:bold 11px/1.2 system-ui;letter-spacing:.08em}
          #instructions #q-pilot::before {content:'PILOT'}
          #instructions #q-shop::before {content:'AIRCRAFT'}
          #instructions :is(#q-pilot,#q-shop,#view-fleet,#guide) {min-height:48px}
          .arcade-key[hidden],button[data-mission-list][hidden]{display:none!important}
          button[data-mission-list]{width:auto;white-space:normal;line-height:1.1;min-height:44px}
          :is(.actions,.buttons,footer):has(>button[data-mission-list]){flex-wrap:wrap}
          .pilot-nav{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
          .pilot-nav .arcade-key{min-width:0}
          #flightDeck #choosePilot{display:flex;align-items:center;gap:5px;justify-content:center;border-radius:8px;width:auto;aspect-ratio:auto;padding:4px 8px;min-height:44px}
          #flightDeck #choosePilot>*{width:30px;height:30px;border-radius:50%;object-fit:cover}
          #flightDeck #choosePilot:before{content:'‹ Back';color:#ffd588;font:bold 14px system-ui;white-space:nowrap}
          @media(max-width:940px){#flightDeck #choosePilot>*{display:none}}
          header #back[data-workshop]{width:auto;padding:0 9px;font:bold 15px system-ui}
          @media(max-width:850px){header:has(#back[data-workshop]) .arcade-key{min-width:0;font-size:12px;padding:4px}header:has(#back[data-workshop]) .arcade-key svg{display:none}}
          #pilotWelcome .arcade-key{align-self:center}
          /* Leave room for both player tabs when Arcade is inserted into a phone header. */
          @media(max-width:520px) {
            #fleet .shopHead:has(.arcade-key){gap:3px;padding-inline:4px;flex-wrap:nowrap}
            #fleet .shopHead .arcade-key{min-width:60px;padding:5px;font-size:11px}
            #fleet .shopHead .arcade-key svg,#fleet .shopHead #pitDriver small{display:none}
            #fleet .shopHead #pitDriver{padding-inline:2px;min-height:44px;text-align:center}
            #fleet .shopHead #wallet{min-height:44px;padding-inline:4px}
            #fleet .shopHead #wallet .credit{font-size:16px}
          }
          @media(max-width:360px) {
            #fleet .shopHead:has(.arcade-key) #pitDriver .face{display:inline-block}
            #fleet .shopHead:has(.arcade-key) #pitDriver div{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
          }
          @media(max-width:740px) { .shopHead:has(.arcade-key) h2 {font-size:18px} }
        `);
        const insert=(el,where='before')=>{
          if(!el||el.dataset.navReady)return;
          el.dataset.navReady='true';
          el[where](key(doc,leave));
        };
        function flightMenus(){
          const host=doc.getElementById('flightDeck');
          const pilot=doc.getElementById('pilotExit');
          if(host && pilot && !pilot.dataset.navReady){
            pilot.dataset.navReady='true';
            const arcade=key(doc,leave);
            const tools=doc.createElement('div');
            tools.className='pilot-nav';
            pilot.before(tools);
            tools.append(pilot,arcade);
            const sync=()=>arcade.hidden=pilot.hidden||pilot.textContent.trim()!=='Back';
            sync();
            new MutationObserver(sync).observe(pilot,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
            const gift=doc.getElementById('giftBoard');
            if(gift){
              gift.parentElement.after(key(doc,leave));
              const rename=()=>{if(gift.textContent.trim()==='Flight board')gift.textContent='Choose mission'};
              new MutationObserver(rename).observe(gift,{childList:true});
              rename();
            }
            const choose=doc.getElementById('choosePilot');
            if(choose){choose.title='Back to pilot selection';choose.setAttribute('aria-label',choose.title)}
          }
          function throughBoard(button){
            const parent=frame.ownerDocument;
            if(host||!parent.getElementById('flightDeck'))return leave();
            // The native return copies pilot changes before removing the child.
            const end=new MutationObserver(()=>{
              if(frame.isConnected)return;
              end.disconnect();
              if(parent.getElementById('flightDeck')?.hidden===false)leave();
            });
            end.observe(frame.parentElement,{childList:true});
            setTimeout(()=>end.disconnect(),1800);
            button.click();
          }
          const hangar=doc.querySelector('header #back[aria-label="Flight board"]');
          if(hangar){
            hangar.textContent='‹ Back';
            hangar.dataset.workshop='yes';
            hangar.setAttribute('aria-label','Back to mission selection');
            hangar.after(key(doc,()=>throughBoard(hangar)));
          }
          for(const button of doc.querySelectorAll('button')){
            if(button.classList.contains('arcade-key'))continue;
            const label=button.textContent.trim();
            if(!/^(?:[‹←]\s*)?(?:flights|flight board|choose a flight|back to flight board)$/i.test(label)&&button.id!=='q-board')continue;
            if(button.id==='giftBoard')continue;
            const text=Array.from(button.childNodes).find(n=>n.nodeType===3&&n.textContent.trim());
            if(text&&label!=='‹ Choose mission')text.textContent=button.id==='q-board'?'‹ Choose mission':'Choose mission';
            button.setAttribute('aria-label','Choose mission');
            button.dataset.missionList='';
            if(button.dataset.navReady)continue;
            button.dataset.navReady='true';
            const arcade=key(doc,()=>throughBoard(button));
            arcade.hidden=button.hidden;
            new MutationObserver(()=>arcade.hidden=button.hidden).observe(button,{attributes:true,attributeFilter:['hidden']});
            button.before(arcade);
          }
        }
        function refresh(){
          if(!frame.isConnected)return;
          if(mode==='kart'){
            const main=doc.querySelector('#leave');
            if(main&&!main.classList.contains('arcade-key'))decorate(main);
            for(const el of doc.querySelectorAll('#crewBack,#leaveGarage,#return')){
              if(!el.closest('.farmSheet'))insert(el);
            }
            for(const overlay of doc.querySelectorAll('[role=dialog]')){
              // Keep a dialog's close corner local. The race and help menus
              // reserve a footer for returning to the arcade.
              if(overlay.querySelector('.arcade-key'))continue;
              const hasExit=Array.from(overlay.querySelectorAll('button')).some(btn=>
                btn.matches('.arcade-key,#leave') || /^arcade$/i.test(btn.textContent.trim()));
              if(!hasExit){
                const footer=overlay.querySelector(':scope > .actions');
                if(footer)footer.append(key(doc,leave));
                else overlay.prepend(key(doc,leave));
              }
            }
          }else if(mode==='sirocco'){
            bindFlightRecovery(doc,frame);
            flightMenus();
            for(const el of doc.querySelectorAll('#q-board,.crew-close,#closeShop,#fleet-back'))insert(el);
            for(const el of doc.querySelectorAll('#q-help'))insert(el,'prepend');
            const done=doc.querySelector('#q-dismiss');
            if(done&&done.textContent==='Back to flight')done.textContent='Done';
          }else{
            for(const btn of doc.querySelectorAll('#arcade-exit,#pause-exit')){
              if(!btn.classList.contains('arcade-key'))decorate(btn);
            }
          }
          for(const nested of doc.querySelectorAll('iframe:not([data-arcade-bound])')){
            nested.dataset.arcadeBound='true';
            watchFrame(nested,mode,leave);
          }
        }
        refresh();
        const menus=new MutationObserver(records=>{
          if(records.some(r=>Array.from(r.addedNodes).some(n=>n.nodeType===1 &&
            (n.matches('button,iframe,dialog,[role=dialog]')||n.querySelector('button,iframe,dialog,[role=dialog]')))))refresh();
        });
        menus.observe(doc.body,{childList:true,subtree:true});
      }
      frame.addEventListener('load',onOpen);
      onOpen();
    }
    function bind(screen,mode,leaveRoom){
      if(mode==='moto')return setupMoto(screen);
      if(!['sirocco','airmail','kart'].includes(mode))return;
      const leave=()=>{
        if(mode==='sirocco')return leaveRoom();
        // Use the outer cartridge's own exit, even from a nested track.
        const doc=screen.querySelector('iframe')?.contentDocument;
        doc?.querySelector(mode==='kart'?'#leave':'#arcade-exit')?.click();
      };
      const frames=new WeakSet();
      const attach=()=>{
        const frame=screen.querySelector('iframe');
        if(!frame||frames.has(frame))return;
        frames.add(frame);
        watchFrame(frame,mode,leave);
      };
      attach();
      const observer=new MutationObserver(attach);
      observer.observe(screen,{childList:true});
      return ()=>observer.disconnect();
    }
    return bind;
  }

  function installCabinetRoom(ui, scenes) {
    // Carry the loaded bitmap across document.open, including reduced motion.
    const painted=entryShot.querySelector('.room-painting');
    if(painted?.complete && painted.naturalWidth)ui.querySelector('.room-painting').replaceWith(painted);
    document.body.append(ui);
    const room = document.querySelector('#cabinet-room');
    const roomStatus = room.querySelector('.cabinet-status');
    const shortcut=room.querySelector('#room-update');
    if(shortcut){
      shortcut.classList.toggle('available',newerBuild);
      if(newerBuild)shortcut.setAttribute('aria-label','Update available');
      shortcut.onclick=event=>{
        event.stopPropagation();
        if(!room.inert&&!room.dataset.zooming)checkUpdate(()=>!room.hidden&&!room.inert&&!room.dataset.screenOpen);
      };
      window.addEventListener('online',()=>publishedRelease().catch(()=>{}));
    }
    const wall = room.querySelector('.cabinet-wall');
    const lobby = document.querySelector('#lobby');
    const scrim = document.querySelector('#scrim');
    const back = document.querySelector('.cabinet-room-return');
    const flightScreen = document.querySelector('#sirocco-screen');
    let flightHtml;
    const crt = document.querySelector('#splash-crt');
    const glass = crt.querySelector('.splash-crt-glass');
    const home = glass.querySelector('.splash-home');
    const homeArt = home.querySelector('.splash-home-art');
    const homeStart = home.querySelector('.splash-home-start');
    const titleArt = document.querySelector('meta[name="arcade-splash-title-art"]')?.content;
    if (titleArt) homeArt.src = titleArt;
    const lobbyParent = lobby.parentNode;
    const afterLobby = lobby.nextSibling;
    paintRoom(wall, scenes);
    lobby.querySelector('.top-actions').prepend(back);
    const modes = {
      kart: ['race-entry', '#mad-maks-screen', []],
      moto: ['moto-entry', '#moto-screen', ['garage','picker']],
      fight: ['fight-entry', '#lobby', []],
      airmail: ['expedition-entry', '#expedition-screen', []],
      sirocco: [null, '#sirocco-screen', []]
    };
    let activeScreen, fromButton, utilityOpen = false;
    let detachNavigation;
    const bindNavigation=installMenuNavigation({room,lobby,home,back,scrim,roomHelp,
      isRoom:()=>utilityOpen, isMoto:()=>activeScreen?.id==='moto-screen'});
    const phaseObserver = new MutationObserver(() => {
      if (activeScreen && activeScreen !== lobby && activeScreen.hidden) returnToRoom();
      else syncMenu();
    });
    const rootObserver = new MutationObserver(() => {
      if (activeScreen && !activeScreen.isConnected) returnToRoom();
    });
    rootObserver.observe(document.body,{childList:true});

    function syncMenu() {
      const mode = fromButton?.dataset.cabinet;
      const onMenu = !!activeScreen && !activeScreen.hidden &&
        (mode === 'fight' || modes[mode][2].includes(activeScreen.dataset.phase));
      document.body.classList.toggle('cabinet-menu-active', onMenu);
      activeScreen?.classList.toggle('cabinet-menu', onMenu);
      back.hidden = mode !== 'fight' || !onMenu || !scrim.hidden;
      if (crt.contains(lobby)) {
        const viewingCRT = onMenu || !home.hidden;
        crt.hidden = !viewingCRT;
        room.hidden = !viewingCRT;
        if (activeScreen === lobby) audio.scene(onMenu ? 'select' : 'silent');
      }
    }
    function showRoom(focus) {
      room.hidden = false;
      lobby.inert = true;
      document.body.classList.add('arcade-room-open');
      audio.scene('room');
      if (focus) (fromButton || room.querySelector('button')).focus({preventScroll:true});
    }
    function hideRoom() {
      room.hidden = true;
      lobby.inert = false;
      document.body.classList.remove('arcade-room-open');
    }
    function returnToRoom() {
      detachNavigation?.();
      detachNavigation=undefined;
      room.getAnimations().forEach(animation => animation.cancel());
      if (!flightScreen.hidden) {
        flightScreen.hidden = true;
        flightScreen.replaceChildren();
      }
      home.inert = true;
      home.hidden = true;
      if (crt.contains(lobby)) {
        lobbyParent.insertBefore(lobby, afterLobby?.parentNode === lobbyParent ? afterLobby : null);
        lobby.style.removeProperty('visibility');
        crt.hidden = true;
        delete room.dataset.screenOpen;
        room.inert = false;
      }
      phaseObserver.disconnect();
      activeScreen?.classList.remove('cabinet-menu');
      activeScreen = undefined;
      utilityOpen = false;
      delete room.dataset.utility;
      room.inert=false;
      syncMenu();
      showRoom(true);
    }
    back.addEventListener('click', returnToRoom);
    home.querySelector('.splash-home-back').addEventListener('click', returnToRoom);
    const previousHome=document.createElement('button');
    previousHome.type='button';
    previousHome.textContent='‹ Back';
    previousHome.className='arcade-key';
    previousHome.hidden=true;
    back.after(previousHome);
    previousHome.onclick=()=>{
      phaseObserver.disconnect();
      lobby.inert=true;
      lobby.style.visibility='hidden';
      home.hidden=false;
      home.inert=false;
      homeStart.focus({preventScroll:true});
    };
    homeStart.addEventListener('click', showFighterSelect);
    new MutationObserver(() => {
      if (scrim.hidden && utilityOpen) returnToRoom();
      else syncMenu();
    }).observe(scrim,{attributes:true,attributeFilter:['hidden']});

    // Move the entire painted room. The real menu stays at its native size below it.
    async function approach(button) {
      if (reducedMotion.matches) return;
      const box = button.getBoundingClientRect();
      const view = room.getBoundingClientRect();
      const x = box.left + box.width * parseFloat(button.style.getPropertyValue('--focusX')) / 100;
      const y = box.top + box.height * parseFloat(button.style.getPropertyValue('--focusY')) / 100;
      const wallBox = wall.getBoundingClientRect();
      const scale = Math.max(2.4, Math.min(4, .67 * view.width / box.width));
      const dx = view.left + view.width / 2 - wallBox.left - (x - wallBox.left) * scale;
      const dy = view.top + view.height / 2 - wallBox.top - (y - wallBox.top) * scale;
      const camera = wall.animate([
        {transform:'none', opacity:1},
        {opacity:1, offset:.44},
        {transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')', opacity:0}
      ], {duration:570,easing:'cubic-bezier(.36,0,.3,1)',fill:'both'});
      const dissolve = room.animate([{opacity:1},{opacity:0}],
        {delay:435,duration:285,easing:'ease-in-out',fill:'both'});
      try { await dissolve.finished.catch(() => {}); }
      finally { camera.cancel(); dissolve.cancel(); }
    }

    function showFighterSelect() {
      audio.cue('select');
      home.inert = true;
      home.hidden = true;
      lobby.inert = false;
      lobby.style.removeProperty('visibility');
      activeScreen = lobby;
      phaseObserver.observe(lobby,{attributes:true,attributeFilter:['hidden']});
      syncMenu();
      document.querySelector('#fight-title')?.focus({preventScroll:true});
    }

    function openFlightCabinet() {
      const frame = document.createElement('iframe');
      frame.title = 'Space Cowboy';
      frame.addEventListener('load', () => {
        const exit = frame.contentDocument.getElementById('leaveArcade');
        if (exit) {
          const doc = frame.contentDocument;
          if(doc.getElementById('flightDeck')){
            exit.hidden=false;
            exit.addEventListener('click',returnToRoom);
            frame.focus({preventScroll:true});
            return;
          }
          doc.head.append(document.querySelector('#flight-menu-theme').content.cloneNode(true));
          exit.hidden = false;
          exit.textContent = '← Arcade';
          exit.addEventListener('click', returnToRoom);
          const leave = doc.createElement('button');
          leave.type = 'button';
          leave.disabled = !!room.dataset.zooming;
          leave.id = 'flight-arcade-back';
          leave.textContent = exit.textContent;
          leave.addEventListener('click', returnToRoom);
          doc.getElementById('hangar')?.prepend(leave);
          frame.focus({preventScroll:true});
        }
      });
      const ready = new Promise(resolve => frame.addEventListener('load',resolve,{once:true}));
      frame.srcdoc = flightHtml;
      flightScreen.replaceChildren(frame);
      flightScreen.hidden = false;
      return Promise.race([ready,delay(1500)]);
    }

    async function openSplashCabinet(button) {
      crt.dataset.measure = 'true';
      crt.hidden = false;
      const showHome = titleArt && await homeArt.decode().then(() => true, () => false);
      room.dataset.screenOpen = 'true';
      room.inert = true;
      document.body.classList.remove('arcade-room-open');
      glass.prepend(lobby);
      lobby.scrollTop = 0;
      lobby.style.visibility = 'hidden';

      delete crt.dataset.measure;
      crt.focus({preventScroll:true});
      previousHome.hidden=!showHome;
      if (showHome) home.hidden = false;
      else lobby.style.removeProperty('visibility');
      await approach(button);
      if (showHome) {
        audio.scene('select');
        home.inert = false;
        homeStart.focus({preventScroll:true});
      } else showFighterSelect();
    }

    home.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!home.inert&&!room.dataset.zooming){
        event.preventDefault();
        event.stopPropagation();
        returnToRoom();
      }
    });
    // Navigate by visible position, so the controls also follow the portrait rows.
    room.addEventListener('keydown',event=>{
      if(room.inert||room.dataset.zooming||event.altKey||event.ctrlKey||event.metaKey)return;
      const direction={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
      if(!direction)return;
      event.preventDefault();
      event.stopPropagation();
      const center=el=>{const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
      const [x,y]=center(event.target);
      const [dx,dy]=direction;
      let next=event.target===room?wall.querySelector('[data-cabinet=fight]'):null;
      if(!next){
        let best=Infinity;
        for(const target of room.querySelectorAll('button')){
          const [tx,ty]=center(target);
          const along=(tx-x)*dx+(ty-y)*dy;
          const across=Math.abs((tx-x)*dy-(ty-y)*dx);
          if(along<=0||along<across*.45)continue;
          if(along+2*across<best){best=along+2*across;next=target;}
        }
      }
      next?.focus({preventScroll:true});
    });
    // The shared help panel normally starts with fighter controls. From the
    // room, lead with the games and retain the detailed tabs and gallery.
    function roomHelp(select=true){
      const tab=document.getElementById('help-tab-modes');
      const panel=document.getElementById('help-panel-modes');
      if(!tab||!panel)return;
      tab.textContent='Games';
      const lead=panel.querySelector('.help-lead');
      if(lead)lead.textContent='Tap a cabinet to play. For two players, turn your screen sideways.';
      const rules=[...panel.querySelectorAll('.help-rule')];
      const games=[
        ['Mad M.A.K.s','Race through the mud or ride the bank. Grab glowing bolts, then use your pickup. Two players can race together.'],
        ['Moto Rally','Pick a rider and bike. Finish races to earn credits and unlock new tracks.'],
        ['Super Splash Bros. & Sisters','Choose your fighters. Build up Bounce and knock your rivals off the stage.'],
        ['At the Mountains of Madness','Fly to Advance Camp and rest at the cot. Jump, dash and pulse through the ice caves. Spend plasma at Main Base.'],
        ['Space Cowboy','Choose a pilot and fly any mission. Continue Campaign picks up where you left off. Win in the assigned craft to switch aircraft.']
      ];
      const list=document.createDocumentFragment();
      for(const [title,body] of games){
        const row=document.createElement('div');
        row.className='help-rule';
        const name=document.createElement('strong'),info=document.createElement('p');
        name.textContent=title;
        info.textContent=body;
        row.append(name,info);
        list.append(row);
      }
      for(const rule of rules){
        if(/^(Start match|Kart Racing|Moto Rally|At the Mountains of Madness|Sirocco Run|Space Cowboy)$/.test(rule.querySelector('strong')?.textContent))rule.remove();
      }
      if(lead)lead.after(list);else panel.prepend(list);
      if(select)tab.click();
    }
    // Settings is redrawn after each preference change. Keep device actions
    // together in the same keyboard and visual order on every redraw.
    const settingsPanel=document.getElementById('dialog');
    new MutationObserver(()=>{
      if(!utilityOpen||settingsPanel.dataset.screen!=='settings')return;
      const row=settingsPanel.querySelector('.game-update-row');
      const offline=settingsPanel.querySelector(':scope > [data-act="offline-save"]');
      if(!row||!offline)return;
      offline.textContent='Save for offline play';
      row.insertBefore(offline,row.querySelector('small'));
    }).observe(settingsPanel,{childList:true});

    room.addEventListener('click', async event => {
      const button = event.target.closest('button');
      if (!button || room.dataset.zooming) return;
      roomStatus.hidden = true;
      delete room.dataset.kartStatus;
      fromButton = button;
      const utility = button.dataset.roomUtility;
      if (utility) {
        room.inert=true;
        room.dataset.utility=utility;
        utilityOpen = true;
        document.getElementById(utility).click();
        if(utility==='help'&&!scrim.hidden)roomHelp();
        if (scrim.hidden) returnToRoom();
        return;
      }
      const mode = button.dataset.cabinet;
      const route = modes[mode];
      if (!route) return;
      const [entry, screen] = route;
      room.dataset.zooming = 'true';

      try {
        if (mode === 'fight') {
          room.dataset.arriving = mode;
          audio.scene('silent');
          audio.cue('zoom');
          await openSplashCabinet(button);
          return;
        }
        if (mode === 'kart') {
          room.dataset.kartStatus = 'Opening…';
          roomStatus.textContent = 'Opening Mad M.A.K.s…';
          roomStatus.hidden = false;
          const ready = await Promise.resolve().then(() => window.CupModeAssets?.prepare('race')).catch(() => false);
          delete room.dataset.kartStatus;
          roomStatus.hidden = !!ready;
          if (!ready) {
            room.dataset.kartStatus = 'Try again';
            roomStatus.textContent = 'Tap Mad M.A.K.s to try again.';
            button.focus({preventScroll:true});
            return;
          }
        }
        if (mode === 'sirocco' && !flightHtml) {
          const loaded = await window.__arcadePart(2, value => {
            if (typeof value?.flightHtml !== 'string' || !value.flightHtml) throw Error('damage');
            flightHtml = value.flightHtml;
          }, 'Opening Space Cowboy');
          if (!loaded) {
            button.focus({preventScroll:true});
            return;
          }
        }
        audio.scene('silent');
        audio.cue('zoom');
        room.dataset.arriving = mode;
        lobby.inert = false;
        if (mode === 'sirocco') await openFlightCabinet();
        else document.getElementById(entry).click();
        activeScreen = document.querySelector(screen);
        if (!activeScreen) {
          lobby.inert = true;
          audio.scene('room');
          return;
        }
        detachNavigation=bindNavigation(activeScreen,mode,returnToRoom);
        phaseObserver.observe(activeScreen,{attributes:true,attributeFilter:['data-phase','hidden']});
        syncMenu();
        await approach(button);
        if (!activeScreen) return;
        hideRoom();
        room.getAnimations().forEach(animation => animation.cancel());
      } finally {
        delete room.dataset.arriving;
        const flightBack = flightScreen.querySelector('iframe')?.contentDocument?.getElementById('flight-arcade-back');
        if (flightBack) flightBack.disabled = false;
        delete room.dataset.zooming;
        if(mode==='sirocco'&&directFlight){
          const flight=directFlight;
          directFlight=null;
          const panel=flightScreen.querySelector('iframe')?.contentWindow;
          if(flight!=='all'&&panel&&!flightScreen.hidden)panel.openFlightNumber?.(flight);
        }
      }
    });
    showRoom(false);
    room.focus({preventScroll:true});
    if(directFlight&&!requestedEntry)room.querySelector('[data-cabinet="sirocco"]')?.click();
  }

  async function unlock(invitation, submitted=false) {
    if (busy) return;
    const suppliedGrant = invitationGrant(invitation);
    if (suppliedGrant) {
      pendingGrant = suppliedGrant;
      saveSetting(pendingGrantKey,suppliedGrant);
      requestFamilyPassword();
      return;
    }
    let token = invitationKey(invitation);
    if (!token) {
      if (!submitted || !invitation.trim()) {
        requestFamilyPassword(false, submitted);
        return;
      }
      busy = true;
      try {
        // Keep older password-protected invitations valid while also allowing
        // the current family password on an existing saved invitation screen.
        if (grantPattern.test(pendingGrant)) token = await familyToken(invitation).catch(() => '');
        if (!token) token = await unlockRootPassword(invitation);
      } catch {
        requestFamilyPassword(true);
        return;
      } finally {
        busy = false;
      }
    }
    if (/^https?:\/\//i.test(invitation.trim())) {
      const link = new URL(invitation.trim());
      if (link.origin === base.origin && (link.pathname === base.pathname || link.pathname === base.pathname + 'play.html')) {
        requestedEntry = link.searchParams.get('m');
      }
    }
    busy = true;
    retryInvitation = '';
    retry.hidden = true;
    form.hidden = true;
    input.value = '';
    show('opening','Opening the arcade');
    try {
      if (!window.isSecureContext || !window.crypto || !crypto.subtle) throw new Error('security');
      if (release.codec === 'gzip' && (typeof DecompressionStream !== 'function' || !Blob.prototype.stream)) throw new Error('version');
      try { cache = await caches.open(cacheName); } catch {}
      doorState('loading','Opening the arcade…');
      decryptionKey=await importInvitation(token);
      gameHtml=await openPart(release,undefined,true);
      // This asset is read from the authenticated cartridge, never from the public shell.
      scenes = Object.fromEntries(Array.from(gameHtml.matchAll(
        /<meta name="cabinet-([a-z]+)" content="(data:image\/webp;base64,[A-Za-z0-9+/=]+)">/g
      ), match => [match[1],match[2]]));
      if (!scenes.room) throw Error('damage');
      paintRoom(entryShot.querySelector('.arcade-room'), scenes);
      downloadProgress(release.bytes);
      keySaved=saveSetting(storageKey,token);
      if(isHomeApp() && keySaved)clearHomeEnrollment();
      if(isAppleBrowser())await issueHomeEnrollment(token);
      pendingGrant='';
      try{localStorage.removeItem(pendingGrantKey)}catch{}
      prepareFamilySharing();
      shellSetup=prepareOffline(cache).catch(()=>false);
      if(navigator.onLine!==false)loadingProbe=publishedRelease().catch(()=>null);
      installLoader();
      window.__arcadeOfflineReady=await hasAll().catch(()=>false);
      busy = false;
      if (resumingDoorUpdate) await openArcade(true);
      else await checkDoor();
    } catch (error) {
      busy = false;
      const messages = {
        invite:['Couldn’t unlock the game','Enter the family password and try again.'],
        damage:['Download didn’t finish','Tap Retry download to get a fresh copy.'],
        download:['Download interrupted','Check your connection, then tap Retry download.'],
        security:['Open the game securely','Use the HTTPS game link in Safari.'],
        version:['Browser update needed','Use a current browser or update iPadOS to open the game.']
      };
      const [title,detail]=messages[error.message]||['Couldn’t open the game','Reconnect and try again.'];
      show('error',title,detail);
      const canRetry = error.message === 'damage' || error.message === 'download';
      retryInvitation = canRetry ? token : '';
      retry.hidden = !canRetry;
      form.hidden = canRetry;
      (canRetry ? retry : input).focus({preventScroll:true});
    }
  }

  checkUpdateButton?.addEventListener('click',()=>checkUpdate());
  retry.addEventListener('click', () => { if (retryInvitation) unlock(retryInvitation); });
  input.addEventListener('input',()=>input.removeAttribute('aria-invalid'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const value=input.value;
    input.value='';
    unlock(value,true);
  });
  const supplied = location.hash;
  if (supplied || location.pathname === base.pathname + 'play.html') {
    // Remove the credential from the visible URL before downloads or game scripts.
    history.replaceState(history.state, '', base.pathname);
  }
  doorState('loading');
  const knownInvitation=supplied || readSetting(storageKey);
  if(knownInvitation)unlock(knownInvitation);
  else if(isHomeApp()){
    show('opening','Opening the arcade');
    readHomeEnrollment().then(unlock);
  }else unlock('');
})();
