const bedroomItems = [["bed", "Bed"], ["wardrobe", "Wardrobe", true, 2], ["side-table", "Bedside table", false, 2]];
const commonRooms = {
  hall: ["Hall", [["tv", "TV unit"], ["seating", "Seating"], ["dining", "Dining"]]],
  kitchen: ["Kitchen", [["cabinets", "Kitchen cabinets", true], ["countertop", "Countertop", true]]],
  bathroom: ["Bathroom", [["vanity", "Vanity"], ["storage", "Bathroom storage"]]],
  "family-lounge": ["Family lounge", [["seating", "Seating"], ["tv", "TV unit"]]],
  "guest-lounge": ["Guest lounge", [["seating", "Seating"], ["storage", "Storage"]]],
  "penthouse-lounge": ["Penthouse lounge", [["seating", "Seating"], ["tv", "TV unit"]]],
  reception: ["Reception", [["desk", "Reception desk"], ["seating", "Waiting area seating"]]],
  "work-area": ["Open work area", [["desk", "Workstation"], ["storage", "Office storage"]]],
  "meeting-room": ["Meeting room", [["table", "Meeting table"], ["storage", "Storage"]]],
  "sales-floor": ["Sales floor", [["display", "Display unit"], ["shelving", "Shelving"]]],
  checkout: ["Checkout", [["counter", "Checkout counter"]]],
  stockroom: ["Stockroom", [["shelving", "Stockroom shelving"]]],
};

export function starterPropertyRooms(propertyId, property) {
  const count = Number.parseInt(property.baseBhk, 10) || 0;
  const bedrooms = Array.from({ length: count }, (_, index) => [
    `bedroom-${index + 1}`, [count === 1 ? "Bedroom" : `Bedroom ${index + 1}`, bedroomItems],
  ]);
  const layout = {
    office: ["reception", "work-area", "meeting-room"],
    retail: ["sales-floor", "checkout", "stockroom"],
    villa: ["family-lounge", "guest-lounge"],
    bungalow: ["family-lounge"],
    penthouse: ["penthouse-lounge"],
  }[propertyId] ?? [];
  const rooms = layout.map(id => [id, commonRooms[id]]);
  if (propertyId !== "office" && propertyId !== "retail") {
    rooms.unshift(["hall", commonRooms.hall], ...bedrooms, ["kitchen", commonRooms.kitchen], ["bathroom", commonRooms.bathroom]);
  }
  return rooms.map(([id, [name, items]]) => ({
    id: `suggested-${id}`, name, items: items.map(([key, name, kitchenWardrobes, maxQuantity = 1]) => ({
      id: `suggested-${id}-${key}`, name, maxQuantity, ...(kitchenWardrobes && { kitchenWardrobes }),
    })),
  }));
}
