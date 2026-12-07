import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Relative asset paths so the built UI loads from file:// inside pywebview.
  base: './',
  plugins: [react(), tailwindcss()],
})
