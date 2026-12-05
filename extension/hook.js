// Clean View for Google Meet: bar-free sharing, page side.
//
// Chrome draws a "Sharing this tab" bar on every tab while a page shares a tab
// the normal way, and keeps it there in full screen. A tab captured through the
// extension gets no bar (Chrome shows a small icon on that tab instead).
//
// This file runs inside the Meet page. When the extension hands it a capture of
// another tab, it holds that capture and gives it to Meet the next time Meet
// asks Chrome for a screen to share. At any other time Meet's request goes to
// Chrome untouched.
(() => {
  if (window.__cleanViewShareHook) return;
  window.__cleanViewShareHook = true;

  const proto = window.MediaDevices && window.MediaDevices.prototype;
  if (!proto || !proto.getDisplayMedia || !proto.getUserMedia) return;

  const askChromeForScreen = proto.getDisplayMedia;
  const getUserMedia = proto.getUserMedia;

  const EVENT_ID = "clean-view:share-id"; // extension -> page: here is a tab to share
  const EVENT_STATE = "clean-view:share-state"; // page -> extension: what happened
  const EVENT_PING = "clean-view:ping";
  const EVENT_PONG = "clean-view:pong";
  const WAIT_MS = 120000; // give up if Meet has not started sharing by then

  let waiting = null; // { stream, timer }: captured, not yet handed to Meet
  let speaker = null; // { stream, audio }: plays the tab's sound on this computer

  const say = (state) => document.dispatchEvent(new CustomEvent(EVENT_STATE, { detail: state }));
  const stopAll = (stream) => stream.getTracks().forEach((track) => track.stop());
  const isLive = (stream) => stream.getTracks().some((track) => track.readyState === "live");

  // Capturing a tab this way silences it on this computer, so play it back here.
  function playLocally(stream) {
    if (!stream.getAudioTracks().length) return;
    const audio = new Audio();
    audio.srcObject = new MediaStream(stream.getAudioTracks());
    audio.play().catch(() => {});
    speaker = { stream, audio };
  }

  function release(stream) {
    if (speaker && speaker.stream === stream) {
      speaker.audio.pause();
      speaker.audio.srcObject = null;
      speaker = null;
    }
    if (waiting && waiting.stream === stream) {
      clearTimeout(waiting.timer);
      waiting = null;
    }
  }

  // Tidy up once sharing stops, whoever stopped it.
  function watch(stream) {
    const timer = setInterval(() => {
      if (isLive(stream)) return;
      clearInterval(timer);
      release(stream);
      say("ended");
    }, 1000);
  }

  // Describe the picture the way Chrome describes a normally shared tab.
  function describeAsTab(track) {
    try {
      const settings = track.getSettings.bind(track);
      track.getSettings = () => ({ cursor: "motion", displaySurface: "browser", logicalSurface: true, ...settings() });
    } catch {}
  }

  async function capture(id) {
    if (waiting) {
      const old = waiting.stream;
      release(old);
      stopAll(old);
    }
    const tab = { chromeMediaSource: "tab", chromeMediaSourceId: id };
    let stream;
    try {
      stream = await getUserMedia.call(navigator.mediaDevices, {
        audio: { mandatory: tab },
        video: { mandatory: { ...tab, maxWidth: 1920, maxHeight: 1080, maxFrameRate: 30 } },
      });
    } catch (err) {
      say("failed:" + ((err && err.name) || "Error"));
      return;
    }
    stream.getVideoTracks().forEach(describeAsTab);
    playLocally(stream);
    watch(stream);
    waiting = {
      stream,
      timer: setTimeout(() => {
        if (!waiting || waiting.stream !== stream) return;
        release(stream);
        stopAll(stream);
        say("dropped");
      }, WAIT_MS),
    };
    say("ready");
  }

  proto.getDisplayMedia = function getDisplayMedia() {
    if (waiting && isLive(waiting.stream)) {
      const { stream, timer } = waiting;
      clearTimeout(timer);
      waiting = null;
      say("used");
      return Promise.resolve(stream);
    }
    return askChromeForScreen.apply(this, arguments);
  };

  document.addEventListener(EVENT_ID, (e) => {
    if (typeof e.detail === "string" && e.detail) capture(e.detail);
  });
  document.addEventListener(EVENT_PING, () => document.dispatchEvent(new Event(EVENT_PONG)));
})();
