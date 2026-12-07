import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { createAnalyticsTracker } from '../googleAnalytics.js';
const track = createAnalyticsTracker(window, document);
export default function GoogleAnalytics() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    track();
  }, [pathname, search, hash]);
  return null;
}
