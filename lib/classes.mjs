export async function listClasses(query) {
  return query(`SELECT c.id, c.starts, c.title, c.capacity, count(r.id) AS booked
    FROM classes c LEFT JOIN class_bookings r ON c.id=r.class_id
    GROUP BY c.id, c.starts, c.title, c.capacity ORDER BY c.starts, c.title`);
}

export async function listAttendees(query, now) {
  return query(`SELECT r.id, r.class_id, r.guest, r.email FROM class_bookings r
    JOIN classes c ON c.id=r.class_id WHERE c.starts>? ORDER BY r.guest`, now);
}
