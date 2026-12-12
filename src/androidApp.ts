import manifest from '../android/AndroidManifest.xml?raw';
import { REPO } from './macApp';
import { createSheet, entries, type Sheet } from './sheet';

/** The Android app's version, read from the app's own manifest so that the page and the app cannot disagree. */
export const ANDROID_VERSION = /android:versionName="([^"]+)"/.exec(manifest)?.[1] ?? '';

/** The package for this version, as android/build.sh names it and its release carries it. */
export const ANDROID_DOWNLOAD = `${REPO}/releases/download/android-v${ANDROID_VERSION}/DeepSpaceLive-${ANDROID_VERSION}.apk`;

/** A phone's outline, its camera and the bar it is swiped up from, at `x`. */
function phone(x: number): string {
  return (
    `<rect x="${x}" y="0.6" width="11.6" height="25.8" rx="1.7"/>` +
    `<circle class="edge" cx="${x + 5.8}" cy="1.75" r="0.32"/>` +
    `<path class="edge" d="M${x + 4.3} 25.55H${x + 7.3}"/>`
  );
}

/**
 * Two phones in the hairlines of the other sheets' plans. On the left, the picture behind the home screen: the
 * ring's floor seen from SLV-5, its far side climbing the sky as a ribbon cut by the shades, under the dock's
 * icons. On the right, the app's one screen, with the choices it offers.
 */
function phones(): string {
  const left = 4;
  const right = 20.4;
  const mid = left + 5.8;
  // The ribbon: the floor's far side, climbing from the horizon and narrowing as it goes, in pieces where the
  // shades cover it; the nearest piece reaches down to the horizon.
  const horizon = 14.65;
  const half = (y: number): number => 0.12 + ((y - 2.6) / (horizon - 2.6)) * 0.62;
  const ribbon = [2.6, 4.6, 6.6, 8.6, 10.6]
    .map((top, i) => {
      const foot = i === 4 ? horizon : top + 1.4;
      const side = (s: number): string => `M${(mid + s * half(foot)).toFixed(2)} ${foot}L${(mid + s * half(top)).toFixed(2)} ${top}`;
      return `<path class="lit" d="${side(-1)}${side(1)}"/>`;
    })
    .join('');
  const clouds = 'M5.6 17.4h1.5M8.4 16.9h2.2M12.4 17.6h1.3M6.6 18.9h2.4M10.6 19.4h1.8M5.2 20.6h1.2M13.1 20.1h1.1';
  const rows: [string, number, string?][] = [
    ['Wallpaper', 3.3, 'head'],
    ['Still', 4.7, 'on'],
    ['Live', 5.9],
    ['System', 7.7, 'head'],
    ['Black hole', 9.1],
    ['Pulsar', 10.3],
    ['Ring', 11.5, 'on'],
    ['Camera', 13.3, 'head'],
    ['WFI imager', 14.7, 'on'],
    ['TIR map', 15.9],
    ['Chase', 17.1],
  ];
  const settings = rows
    .map(([t, y, kind]) => {
      if (kind === 'head') return `<text class="dim" x="${right + 1.2}" y="${y}">${t}</text><path class="edge" d="M${right + 1.2} ${y + 0.45}H${right + 10.4}"/>`;
      const dot = `<circle cx="${right + 1.6}" cy="${y - 0.27}" r="0.33"/>` + (kind === 'on' ? `<circle class="dot" cx="${right + 1.6}" cy="${y - 0.27}" r="0.15"/>` : '');
      return dot + `<text x="${right + 2.4}" y="${y}">${t}</text>`;
    })
    .join('');
  return (
    '<svg class="plan phones" viewBox="0 0 36 27" role="img" aria-label="Two phones: the ring behind the home screen, and the app’s screen of choices">' +
    phone(left) +
    // The floor's horizon, bowed up a little, and its air along it.
    `<path class="lit" d="M${left} 15.4Q${mid} 13.9 ${left + 11.6} 15.4"/>` +
    `<path class="lit far" d="M${left} 14.9Q${mid} 13.4 ${left + 11.6} 14.9"/>` +
    ribbon +
    `<path class="ink" d="${clouds}"/>` +
    // The dock: four icons and the search bar.
    [5.7, 8.5, 11.3, 14.1].map((x) => `<circle class="edge" cx="${x - 0.3}" cy="22" r="0.85"/>`).join('') +
    `<rect class="edge" x="${left + 1.1}" y="23.5" width="9.4" height="1.15" rx="0.57"/>` +
    phone(right) +
    settings +
    `<rect class="lit" x="${right + 1.2}" y="21.9" width="9.2" height="1.6" rx="0.25"/>` +
    `<text class="set" x="${right + 5.8}" y="22.97">Set as wallpaper</text>` +
    '</svg>'
  );
}

/** The sheet that offers the Android app: what it does, the download, how to put it in place, and what it needs. */
export function createAndroidSheet(): Sheet {
  const notes = `${REPO}/releases/tag/android-v${ANDROID_VERSION}`;
  const spec: [string, string][] = [
    ['Version', `${ANDROID_VERSION}, <a href="${notes}" target="_blank" rel="noopener">what changed</a>`],
    ['Needs', 'Android 8.0 or later, on a phone or tablet that draws WebGL 2'],
    ['Download', 'An APK of about 0.3 MB, from this page’s releases rather than Google Play'],
    ['Signed', 'With the project’s own key, the same for every version, so each installs over the last'],
    ['Source', `<a href="${REPO}/tree/main/android" target="_blank" rel="noopener">The android folder of the page’s repository</a>`],
  ];
  return createSheet({
    title: 'DeepSpaceLive for Android',
    sub: `Version ${ANDROID_VERSION}`,
    body:
      `<div class="lead"><figure>${phones()}<figcaption class="label">The picture behind the home screen, and the app</figcaption></figure>` +
      '<div><p>The page as your phone’s wallpaper, behind the home screen and the lock screen. In the app you choose the system, the craft and its camera: the picture as an eye would see it, an instrument’s map in false colour, or the craft itself from outside.</p>' +
      '<p>As a still, the picture is drawn once at your screen’s full size and set like a photograph, then nothing runs. It is drawn again every day or every 6 hours, or only when you ask. The home screen has the title bar under the status bar; the lock screen keeps clear for the clock.</p>' +
      '<p>Or live, moving on the real clock: drawn only while it can be seen, at the frame rate and quality you choose, and with half the frames in Battery Saver.</p>' +
      '<div class="get">' +
      `<a href="${ANDROID_DOWNLOAD}" download><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 1.5v6.6M3.3 5.5 6 8.2l2.7-2.7M2 10.6h8"/></svg>Download for Android</a>` +
      `<span class="label">Version ${ANDROID_VERSION}, about 0.3 MB</span></div></div></div>` +
      '<section><h3 class="label">Putting it in place</h3><ol class="steps">' +
      `<li>On the phone, download DeepSpaceLive-${ANDROID_VERSION}.apk and open it. Android asks whether your browser may install apps: allow it, then choose Install.</li>` +
      '<li>Open DeepSpaceLive, choose a system, a craft and a camera, and tap Set as wallpaper. A still takes a few seconds to draw, then it is in place. With the Chase camera, Frame the craft lets you go round it and pick the angle first.</li>' +
      '<li>For Live, the phone shows a preview first: tap Set wallpaper there, and choose the home screen, the lock screen or both if it asks.</li></ol>' +
      '<p class="note">The app is not from Google Play, so Play Protect may ask you to confirm it the first time. To remove it, set another wallpaper and uninstall DeepSpaceLive as you would any app.</p></section>' +
      `<section><h3 class="label">Specification</h3><dl class="spec">${entries(spec)}</dl></section>`,
  });
}
