import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function serviceProviderEntry(server) {
  server.middlewares.use((req, res, next) => {
    const pathname = (req.url || '').split('?')[0];
    const search = (req.url || '').slice(pathname.length);
    if (pathname === '/service-provider') {
      res.writeHead(302, { Location: `/service-provider/${search}` });
      res.end();
      return;
    }
    if (pathname === '/service-provider/') req.url = `/service-provider/index.html${search}`;
    next();
  });
}

export default defineConfig({
  plugins: [react(), { name: 'service-provider-entry', configureServer: serviceProviderEntry, configurePreviewServer: serviceProviderEntry }],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/media': 'http://127.0.0.1:3000'
    }
  }
});
