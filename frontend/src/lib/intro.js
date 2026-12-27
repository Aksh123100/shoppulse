// Intro animations play on the first visit of a browser session only.
const KEY = 'shoppulse_intro_played'

export const shouldPlayIntro = () => !sessionStorage.getItem(KEY)
export const markIntroPlayed = () => sessionStorage.setItem(KEY, '1')
