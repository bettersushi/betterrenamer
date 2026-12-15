import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { installTouchGestures } from './touchGestures'
import { registerMediaServiceWorker } from './mediaStream'

installTouchGestures()
registerMediaServiceWorker()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
