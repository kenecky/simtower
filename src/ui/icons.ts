const p = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${d}"/></svg>`;
export const icon = {
  build: p('M3 20h18v2H3zM5 11h6v8H5zM13 5h6v14h-6zM5 4h6v5H5z'),
  mission: p('M5 2h2v20H5zM8 3h12l-3 5 3 5H8z'),
  money: p('M3 20V10h4v10zM10 20V4h4v16zM17 20v-7h4v7z'),
  pause: p('M6 4h4v16H6zM14 4h4v16h-4z'),
  s1: p('M7 4l12 8-12 8z'),
  s2: p('M3 5l9 7-9 7zM12 5l9 7-9 7z'),
  s4: p('M1 6l7 6-7 6zM8.500 6l7 6-7 6zM16 6l7 6-7 6z'),
  office: p('M3 4h18v12H3zM5 6v8h14V6zM9 18h6v2H9z'),
  condo: p('M12 2l11 10h-3v10H4V12H1zM10 15v7h4v-7z'),
  food: p('M5 2h2v6h1V2h2v7l-1.500 2v11h-2V11L5 9zM15 2c3 0 4 4 4 8h-2v12h-2z'),
  stairs: p('M3 21v-5h5v-5h5V6h5V2h3v19z'),
  elevator: p('M4 2h16v20H4zM8 10h8l-4-5zM8 14h8l-4 5z'),
  lobby: p('M2 4h20v3H2zM4 8h3v11H4zM10.500 8h3v11h-3zM17 8h3v11h-3zM2 20h20v2H2z'),
  gear: p('M10 2h4l.6 2.700 2.300 1.300 2.600-.9 2 3.500-2 1.800v2.800l2 1.800-2 3.500-2.600-.9-2.300 1.300L14 22h-4l-.6-2.700-2.300-1.300-2.600.9-2-3.500 2-1.800v-2.800l-2-1.800 2-3.500 2.600.9 2.300-1.300zM12 8.500a3.500 3.500 0 100 7 3.500 3.500 0 000-7z'),
  close: p('M5 3.600L12 10.600 19 3.600 20.400 5 13.400 12 20.400 19 19 20.400 12 13.400 5 20.400 3.600 19 10.600 12 3.600 5z'),
};
