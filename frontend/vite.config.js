import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vercel preview deployments run on sample data in the browser: the production backend
// may not have this branch's endpoints yet, and a preview must never message customers.
// Set VITE_DEMO yourself ("true" or "false") to override.
const demo = process.env.VITE_DEMO ?? String(process.env.VERCEL_ENV === 'preview')

export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_DEMO': JSON.stringify(demo),
  },
  server: {
    port: 5173,
  },
})
