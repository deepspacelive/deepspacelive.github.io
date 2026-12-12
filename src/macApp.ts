import plist from '../mac/Info.plist?raw';
import { createSheet, entries, type Sheet } from './sheet';

/** The Mac app's version, read from the app's own Info.plist so that the page and the app cannot disagree. */
export const MAC_VERSION = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1] ?? '';
export const REPO = 'https://github.com/deepspacelive/deepspacelive.github.io';
/**
 * This version's disk image, as mac/release.sh names it and its release carries it. Not the newest release's: the
 * Mac and Android apps are released apart, and the newest release can be the other one's.
 */
export const MAC_DOWNLOAD = `${REPO}/releases/download/mac-v${MAC_VERSION}/DeepSpaceLive-${MAC_VERSION}.dmg`;

/**
 * A Mac's screen with the picture on it and the app's menu dropped from the menu bar, in the hairlines of the
 * other sheets' plans. The menu lists what the app's own menu does, shortened.
 */
function desk(): string {
  const rows: [string, number, string?][] = [
    ['DeepSpaceLive', 3.95, 'dim'],
    ['Black hole', 6.05],
    ['Pulsar', 7.35],
    ['Ring', 8.65],
    ['Craft', 9.95, 'more'],
    ['Camera', 11.25, 'more'],
    ['Frame rate', 13.35, 'more'],
    ['Quality', 14.65, 'more'],
    ['Pause', 16.75],
    ['Open at login', 18.05],
  ];
  const text = rows
    .map(([t, y, kind]) => `<text x="25.3" y="${y}"${kind === 'dim' ? ' class="dim"' : ''}>${t}</text>` + (kind === 'more' ? `<path d="M33.75 ${(y - 0.56).toFixed(2)}l0.28 0.27-0.28 0.27"/>` : ''))
    .join('');
  return (
    '<svg class="plan desk" viewBox="0 0 36 27" role="img" aria-label="A Mac’s screen with the picture on it behind the desktop, and the app’s menu open under its planet in the menu bar">' +
    '<defs><mask id="desk-far"><rect width="36" height="27" fill="#fff"/><circle cx="12" cy="13.6" r="2.75" fill="#000"/></mask></defs>' +
    // The screen and its stand.
    '<rect x="0.5" y="0.5" width="35" height="23" rx="0.8"/><path d="M15.4 23.5 14.9 26H21.1L20.6 23.5"/>' +
    // The picture: the black hole, its disk passing behind and in front, and the far side of the disk bent up over the top.
    '<g transform="rotate(-8 12 13.6)"><path class="lit" mask="url(#desk-far)" d="M3.4 13.6A8.6 1.8 0 0 1 20.6 13.6"/><path class="lit far" d="M7 12.6A5 3.6 0 0 1 17 12.6"/></g>' +
    '<circle class="hole" cx="12" cy="13.6" r="2.4"/>' +
    '<g transform="rotate(-8 12 13.6)"><path class="lit" d="M3.4 13.6A8.6 1.8 0 0 0 20.6 13.6"/></g>' +
    // The menu bar: the frontmost app's menus on the left, the status items on the right, the planet among them.
    '<path class="edge" d="M0.5 2.2H35.5"/>' +
    '<path class="ink" d="M1.7 1.35H2.5M3.5 1.35H5.6M6.5 1.35H7.9M8.8 1.35H10.1M29.4 1.35H30.4M31.3 1.35H32M32.9 1.35H34.6"/>' +
    '<rect class="hi" x="24.1" y="0.62" width="2.4" height="1.42" rx="0.3"/>' +
    '<g class="lit" transform="translate(25.3 1.33)"><circle r="0.4"/><ellipse rx="0.92" ry="0.27" transform="rotate(-20)"/></g>' +
    // Its menu, dropped under it.
    '<rect class="menu" x="23.9" y="2.5" width="10.8" height="16.35" rx="0.5"/>' +
    '<path class="edge" d="M24.4 4.75H34.2M24.4 12.05H34.2M24.4 15.45H34.2"/>' +
    '<path class="lit" d="M24.35 5.65l0.3 0.28 0.48-0.58"/>' +
    text +
    '</svg>'
  );
}

/** The sheet that offers the Mac app: what it does, the download, how to put it in place, and what it needs. */
export function createMacSheet(): Sheet {
  const notes = `${REPO}/releases/tag/mac-v${MAC_VERSION}`;
  const spec: [string, string][] = [
    ['Version', `${MAC_VERSION}, <a href="${notes}" target="_blank" rel="noopener">what changed</a>`],
    ['Needs', 'macOS 13 Ventura or later'],
    ['Runs on', 'Apple silicon and Intel'],
    ['Download', 'A disk image of about 1 MB'],
    ['Signed', 'Developer ID, notarized by Apple'],
    ['Source', `<a href="${REPO}/tree/main/mac" target="_blank" rel="noopener">The mac folder of the page’s repository</a>`],
  ];
  return createSheet({
    title: 'DeepSpaceLive for Mac',
    sub: `Version ${MAC_VERSION}`,
    body:
      `<div class="lead"><figure>${desk()}<figcaption class="label">The picture, and the menu bar</figcaption></figure>` +
      '<div><p>The page as your desktop picture. The Mac app draws it behind the icons on your desktop, on every display, and keeps out of the way: it has no window and no Dock icon, only a ringed planet in the menu bar.</p>' +
      '<p>From that planet you choose the system, the craft and its camera, how many frames a second it draws and how finely, and whether it opens when you log in. With the Chase camera, Frame the Craft lets you go round it and pick the angle.</p>' +
      '<p>It saves its effort for when someone is looking. It stops while windows cover the whole screen, the display sleeps or the Mac is locked, comes slowly to rest when the Mac is left alone, and draws half as many frames on battery.</p>' +
      '<div class="get">' +
      `<a href="${MAC_DOWNLOAD}" download><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 1.5v6.6M3.3 5.5 6 8.2l2.7-2.7M2 10.6h8"/></svg>Download for Mac</a>` +
      `<span class="label">Version ${MAC_VERSION}, about 1 MB</span></div></div></div>` +
      '<section><h3 class="label">Putting it in place</h3><ol class="steps">' +
      '<li>Open DeepSpaceLive.dmg and drag DeepSpaceLive into Applications.</li>' +
      '<li>Open it from Applications. The picture takes the place of your desktop picture, and the planet appears in the menu bar.</li>' +
      '<li>To have it start with your Mac, choose Open at Login from the planet’s menu.</li></ol>' +
      '<p class="note">On a MacBook with a notch, a full menu bar can hide the planet: open the app again and its menu comes up where the pointer is. To remove the app, choose Quit DeepSpaceLive from its menu and move it from Applications to the Trash.</p></section>' +
      `<section><h3 class="label">Specification</h3><dl class="spec">${entries(spec)}</dl></section>`,
  });
}
