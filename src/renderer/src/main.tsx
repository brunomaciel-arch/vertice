import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import PlayersApp from './PlayersApp'

// the same bundle serves the GM window and the players window (second screen, opened with #players)
const players = location.hash === '#players'

createRoot(document.getElementById('root')!).render(<StrictMode>{players ? <PlayersApp /> : <App />}</StrictMode>)
