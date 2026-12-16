export const posterWeek = '2026-12-14';
export const posterEvents = [
  ['garay-20261215-kruh', '2026-12-15T17:00:00+01:00', 'Kruhový trénink'],
  ['garay-20261216-kruh', '2026-12-16T15:30:00+01:00', 'Kruhový trénink'],
  ['garay-20261217-family', '2026-12-17T17:00:00+01:00', 'Family fitness'],
  ['garay-20261220-mma', '2026-12-20T09:00:00+01:00', 'MMA fitness'],
  ['garay-20261220-kruh', '2026-12-20T09:00:00+01:00', 'Kruhový trénink pro dospělé'],
  ['garay-20261220-family', '2026-12-20T10:00:00+01:00', 'Family fitness'],
].map(([id, starts, title]) => ({ id, starts: Date.parse(starts), title, capacity: null, booked: 0 }));
