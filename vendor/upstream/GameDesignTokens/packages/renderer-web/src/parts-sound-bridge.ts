/**
 * @gdt/renderer-web — Sound on the parts page
 *
 * Owns: `gdtPlaySound(name)` for the script of the parts, and the messages that bring the sounds and the mute.
 * Must not know: which sounds there are or where they are stored. The page can load nothing itself, so whoever shows
 * it hands the files over; a page that gets none, such as the one that is captured, stays silent.
 *
 *   to the page:   gdt:set-sounds { files: { name: ArrayBuffer } }, gdt:set-muted { muted }, gdt:play-sound { name }
 *   from the page: { __gdtParts: true, type: 'gdt:parts-ready' }, once it takes messages
 */
export const PARTS_SOUND_JS = `(function () {
  var files = null, buffers = new Map(), muted = false, audio = null, output = null;
  function setSounds(given) {
    files = new Map(Object.entries(given));
    buffers = new Map();
    if (files.size === 0) return;
    if (!audio) {
      audio = new AudioContext();
      output = audio.createGain();
      output.gain.value = muted ? 0 : 1;
      output.connect(audio.destination);
    }
    var into = buffers;
    files.forEach(function (bytes, name) {
      audio.decodeAudioData(bytes).then(
        function (buffer) { into.set(name, buffer); },
        function (err) { console.warn('[GDT] Sound "' + name + '" cannot be read', err); }
      );
    });
  }
  function play(name) {
    if (!buffers.has(name)) return;
    var source = audio.createBufferSource();
    source.buffer = buffers.get(name);
    source.connect(output);
    source.start();
  }
  window.gdtPlaySound = function (name) {
    if (!files) return;
    if (!files.has(name)) return console.warn('[GDT] There is no sound "' + name + '"');
    if (audio && audio.state !== 'running') {
      audio.resume();
      // Until the first click the browser holds audio back, and would play everything asked for meanwhile at once
      if (!navigator.userActivation.hasBeenActive) return;
    }
    play(name);
  };
  window.addEventListener('message', function (ev) {
    var msg = ev.data;
    if (ev.source !== window.parent || !msg || !msg.__gdtParent) return;
    if (msg.type === 'gdt:set-sounds') setSounds(msg.files);
    if (msg.type === 'gdt:set-muted') {
      muted = msg.muted;
      if (output) output.gain.value = muted ? 0 : 1;
    }
    // Asked for by a click outside this page, which counts for its audio but not as a click in it
    if (msg.type === 'gdt:play-sound' && audio) {
      audio.resume();
      play(msg.name);
    }
  });
  window.parent.postMessage({ __gdtParts: true, type: 'gdt:parts-ready' }, '*');
})();`;
