type Location = { aisle: string | null; section: string | null; shelf: string | null };

/** "Aisle 3 · Section B · Shelf 2", skipping empty parts; "" when there's none. */
export function locationText({ aisle, section, shelf }: Location): string {
  return [aisle && `Aisle ${aisle}`, section && `Section ${section}`, shelf && `Shelf ${shelf}`]
    .filter(Boolean)
    .join(" · ");
}
