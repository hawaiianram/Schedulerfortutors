import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './', // Crucial: Allows assets to load when running as a desktop app
  build: {
    chunkSizeWarningLimit: 1600,
  }
})