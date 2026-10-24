/** Links for subscribing a phone to a user's ntfy topic (the bot sends to ntfy.sh, see jobbot/notify.py). */

export const NTFY_HOST = "ntfy.sh";
export const TOPIC = /^jobradar-[0-9a-f]{12}$/;

export const NTFY_APPS = {
  android: "https://play.google.com/store/apps/details?id=io.heckel.ntfy",
  ios: "https://apps.apple.com/us/app/ntfy/id1625396347",
};

export function ntfyLinks(topic: string) {
  // The Android app opens ntfy://host/topic links and subscribes to the topic (docs.ntfy.sh/subscribe/phone)
  const deep = `ntfy://${NTFY_HOST}/${topic}?display=Job+Radar`;
  return {
    deep,
    // Chrome on Android: open the app if it's installed, otherwise go to its Play Store page
    androidIntent: `intent://${NTFY_HOST}/${topic}?display=Job+Radar#Intent;scheme=ntfy;package=io.heckel.ntfy;S.browser_fallback_url=${encodeURIComponent(NTFY_APPS.android)};end`,
    web: `https://${NTFY_HOST}/${topic}`,
  };
}
