/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api.js';
const Visibility = createContext({ southVisible: false, loading: true, refresh: async () => {} });
export const useForumVisibility = () => useContext(Visibility);
export default function ForumVisibility({ children }) {
  const [state, setState] = useState({ southVisible: false, loading: true });
  async function refresh() {
    try {
      const data = await api('/public/forum-visibility');
      setState({ southVisible: data.south_forum_visible === true, loading: false });
    } catch {
      setState({ southVisible: false, loading: false });
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  return <Visibility.Provider value={{ ...state, refresh }}>{children}</Visibility.Provider>;
}
