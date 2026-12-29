export const GA_MEASUREMENT_ID = 'G-S0CVYCPBYK';
const hosts = ['retailjewellerindiaforum.com', 'www.retailjewellerindiaforum.com'];
export function canTrackAnalyticsPage(url) {
  if (!hosts.includes(url.hostname)) return false;
  if (
    /^\/(?:admin|provider|provider-profile|relationship-manager|operations|gate|event-pass|meeting-feedback|activate-account|checkout|cart|registration|my-account|delegate-pass|service-provider)(?:\/|$)/.test(
      url.pathname,
    )
  )
    return false;
  if (/(?:^#|[&?])(?:invite|token|invitation)=/i.test(url.hash)) return false;
  return [...url.searchParams.keys()].every((key) => /^(?:utm_[a-z_]+|fbclid|gclid)$/.test(key));
}
export function createAnalyticsTracker(win, doc) {
  let initialized = false,
    lastPath = null,
    previousPage = '';
  return function track() {
    const url = new URL(win.location.href);
    const allowed = canTrackAnalyticsPage(url);
    win[`ga-disable-${GA_MEASUREMENT_ID}`] = !allowed;
    if (!allowed) {
      lastPath = null;
      return;
    }
    if (lastPath === url.pathname) return;
    const location = `${url.origin}${url.pathname}`;
    let referrer = previousPage;
    if (!referrer && doc.referrer) {
      try {
        referrer = new URL(doc.referrer).origin + '/';
      } catch {
        /* invalid referrer */
      }
    }
    win.dataLayer = win.dataLayer || [];
    if (!win.gtag)
      win.gtag = function () {
        win.dataLayer.push(arguments);
      };
    // Always override the URL/referrer before loading or sending events: no query strings or fragments.
    win.gtag('set', { page_location: location, page_referrer: referrer, send_page_view: false });
    if (!initialized) {
      win.gtag('js', new Date());
      win.gtag('config', GA_MEASUREMENT_ID, {
        send_page_view: false,
        page_location: location,
        page_referrer: referrer,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      });
      const script = doc.createElement('script');
      script.async = true;
      script.referrerPolicy = 'origin';
      script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
      doc.head.appendChild(script);
      initialized = true;
    }
    win.gtag('event', 'page_view', {
      send_to: GA_MEASUREMENT_ID,
      page_location: location,
      page_referrer: referrer,
      page_title: doc.title,
    });
    previousPage = location;
    lastPath = url.pathname;
  };
}
