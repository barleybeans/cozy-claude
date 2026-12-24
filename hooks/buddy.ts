// The buddy: a small block critter on a 16 by 11 grid, drawn with pixels as
// fine as the backgrounds'. CSS moves whole pixels, so it never looks smooth.
const WIDE = 16
const TALL = 11
const PIXEL = 2.75

export const BUDDY_SIZE = { width: WIDE * PIXEL, height: TALL * PIXEL }

// Limbs reach a pixel into the body, so no gap opens as they move.
const BODY = '<path d="M4 3h8v6h-8z"/>'
const LEFT_ARM = 'M2 5h3v2h-3z'
const RIGHT_ARM = 'M11 5h3v2h-3z'
const RAISED_ARM = 'M12 2h2v3h-1v1h-2v-2h1z'
const LEGS_A = 'M4 8h1v3h-1zM9 8h1v3h-1z'
const LEGS_B = 'M6 8h1v3h-1zM11 8h1v3h-1z'

const CSS = `
.b{fill:#d97757}.e{fill:#1f1410}
@keyframes blink{0%,95%{transform:none}96%,99%{transform:translateY(1px) scaleY(0)}to{transform:none}}
@keyframes hop{0%,88%{transform:none}89%,90%{transform:translateY(-1px)}91%,92%{transform:translateY(-2px)}93%,94%{transform:translateY(-1px)}95%,to{transform:none}}
@keyframes down{0%,60%{opacity:1}60.1%,72%{opacity:0}72.1%,to{opacity:1}}
@keyframes up{0%,60%{opacity:0}60.1%,72%{opacity:1}72.1%,to{opacity:0}}
@keyframes wag{0%,50%{transform:none}50.1%,to{transform:translate(0,1px)}}
@keyframes step{0%,50%{transform:none}50.1%,to{transform:translateY(-1px)}}
.eyes{animation:blink 4.6s steps(1) infinite}
.hop{animation:hop 11s steps(1) infinite}
.rest{animation:down 9s steps(1) infinite}
.wave{opacity:0;animation:up 9s steps(1) infinite}
.wag{animation:wag .7s steps(1) infinite}
.work .bob{animation:step .5s steps(1) infinite}
.work .one{animation:step .5s steps(1) infinite}
.work .two{animation:step .5s steps(1) -.25s infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`

export const buddy = (isWorking: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDE} ${TALL}" width="${BUDDY_SIZE.width}" height="${BUDDY_SIZE.height}" shape-rendering="crispEdges"><style>${CSS}</style>` +
  `<g class="${isWorking ? 'work' : 'hop'}"><g class="b"><path class="one" d="${LEGS_A}"/><path class="two" d="${LEGS_B}"/></g>` +
  `<g class="bob"><g class="b">${BODY}<path d="${LEFT_ARM}"/><path class="rest" d="${RIGHT_ARM}"/><g class="wave"><path class="wag" d="${RAISED_ARM}"/></g></g>` +
  '<g class="eyes"><path class="e" d="M5 4h1v1h-1zM10 4h1v1h-1z"/></g></g></g></svg>'

// Hidden bar: the critter's head peeks over the chat bar's top edge, eyes turned
// down to the words being typed, blinking now and then.
const PEEK_CSS = `
.b{fill:#d97757}.e{fill:#1f1410}
@keyframes blink{0%,93%{opacity:1}94%,97%{opacity:0}98%,to{opacity:1}}
@keyframes look{0%,45%{transform:none}46%,70%{transform:translateX(1px)}71%,to{transform:none}}
@keyframes rise{0%,80%{transform:none}81%,86%{transform:translateY(-1px)}87%,to{transform:none}}
.eyes{animation:blink 5s steps(1) infinite,look 13s steps(1) infinite}
.head{animation:rise 17s steps(1) infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`

export const PEEK_SIZE = { width: 12 * PIXEL, height: 6 * PIXEL }

export const peek = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 6" width="${PEEK_SIZE.width}" height="${PEEK_SIZE.height}" shape-rendering="crispEdges"><style>${PEEK_CSS}</style>` +
  '<g class="head"><path class="b" d="M2 1h8v5h-8zM0 4h2v2h-2zM10 4h2v2h-2z"/>' +
  '<g class="eyes"><path class="e" d="M4 3h1v1h-1zM8 3h1v1h-1z"/></g></g></svg>'
