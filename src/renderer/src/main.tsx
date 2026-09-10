import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { applyGlassDocument, readGlassClear, readGlassOn } from './lib/glass'
import './index.css'

applyGlassDocument(readGlassOn(), readGlassClear())

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
