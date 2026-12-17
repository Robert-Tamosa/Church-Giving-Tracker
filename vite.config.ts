import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

export default defineConfig({
  server: { port: 3000 },
  plugins: [
    tailwindcss(),
    tanstackStart(), // must come before react()
    nitro(), // Node server output (.output/); Vercel/Netlify presets are auto-detected
    viteReact(),  
  ],
  resolve: {
    tsconfigPaths: true,
    }
})
