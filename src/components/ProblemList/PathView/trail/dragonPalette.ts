/** Shared pigment palette. Every body part uses the same gold/jade family. */
export const dragonPalette = (completed: boolean) => ({
  skin: completed ? '#388b45' : '#c78416',
  scales: completed ? '#66b84c' : '#e8ad24',
  highlight: completed ? '#a0d779' : '#f8d56a',
  belly: completed ? '#c6e6a1' : '#ffe3a1',
  dark: completed ? '#23543b' : '#8b410f',
  mane: completed ? '#255a42' : '#9f3217',
  maneLight: completed ? '#8aa951' : '#df7d29',
  fin: completed ? '#31836c' : '#ba481a',
  claw: '#402c26',
});
