const paths={
 cards:'M8 5 5 4a1 1 0 0 0-1.2.8L1 17a1 1 0 0 0 .8 1.2L5 19 M9 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2Z M15 9l2 3-2 3-2-3Z',
 history:'M3 12a9 9 0 1 0 2-5.6L3 9m0-5v5h5m4-2v5l3 2',
 stats:'M4 20v-8m7 8V4m7 16V9',
 volume:'M3 9h4l5-4v14l-5-4H3Z M16 8q4 4 0 8m3-11q7 7 0 14',
 mute:'M3 9h4l5-4v14l-5-4H3Z M16 10l5 5m-5 0 5-5',
 settings:'M10 3l.5-1h3L14 4l2 .9 2.3-.7 2 2-1 2.5 1 1.5 2 .5v3l-2 .6-1 1.8 1 2.2-2.4 2.3-2.2-1-1.7.9-.5 2h-3l-.7-2-2-.9-2 1-2.2-2.3 1-2.3-1-1.7-2-.5v-3l2-.6 1-1.8-.9-2.2 2.2-2.1 2.3.8L10 4Z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0',
 people:'M14 20v-2a6 5 0 0 0-12 0v2 M11.5 7a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0M16 4a3.5 3.5 0 0 1 0 6.5M17 14q5 0 5 6',
 coin:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0 M17 12a5 5 0 1 0-10 0 5 5 0 1 0 10 0M12 3v4m0 10v4M3 12h4m10 0h4',
 expand:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5',
 user:'M16 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0M4 21a8 6 0 0 1 16 0',
 spark:'M10 3Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-10ZM19 2v6m-3-3h6',
 eye:'M1 12q11-16 22 0-11 16-22 0ZM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
 hidden:'M3 3l18 18M5 7q-2 1-4 5 5 8 14 7M9 5q9-1 14 7l-3 4',
 list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
 right:'m9 5 7 7-7 7',close:'M6 6l12 12M6 18 18 6', arrow:'M4 12h16m-6-6 6 6-6 6',
 info:'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M12 11v5m0-9v.4',
 flash:'M14 2 4 14h7l-1 8 10-12h-7Z',
 chart:'M3 17l6-7 4 4 8-9m-6 0h6v6',
 clock:'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M12 6v6l4 2'
}
export const icon=name=>'<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(i=>i.outerHTML=icon(i.dataset.icon))
