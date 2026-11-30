// Single canonical location table for the whole app. The create page's
// LOCATION_COORDINATES and MapSearch both used to keep their own copies
// with conflicting coordinates (Katpadi was 12.9717, 79.1325 in one and
// 12.96695, 79.14175 here); this table is the only source of truth now.
// VIT University stays first.
export const POPULAR_LOCATIONS = [
    // Priority Locations (Requested Order)
    { id: "vit-university", label: "VIT University", context: "Vellore, Tamil Nadu", lat: 12.9692, lng: 79.1559 },
    { id: "katpadi-railway-station", label: "Katpadi Railway Station", context: "Vellore, Tamil Nadu", lat: 12.9683, lng: 79.1361 },
    { id: "chennai-airport-maa", label: "Chennai International Airport (MAA)", context: "Chennai, Tamil Nadu", lat: 12.9941, lng: 80.1709 },
    { id: "bengaluru-airport-blr", label: "Bengaluru International Airport (BLR)", context: "Bengaluru, Karnataka", lat: 13.1986, lng: 77.7066 },

    // Campus Locations
    { id: "vit-main-gate", label: "VIT Main Gate", context: "VIT Vellore", lat: 12.9692, lng: 79.1559 },
    { id: "vit-sjt", label: "VIT SJT", context: "VIT Vellore", lat: 12.9714, lng: 79.1591 },
    { id: "vit-tt", label: "VIT TT", context: "VIT Vellore", lat: 12.9705, lng: 79.1575 },
    { id: "vit-mens-hostel", label: "VIT Men's Hostel", context: "VIT Vellore", lat: 12.9725, lng: 79.1605 },
    { id: "vit-ladies-hostel", label: "VIT Ladies Hostel", context: "VIT Vellore", lat: 12.9685, lng: 79.1545 },
    { id: "vit-foodys", label: "VIT Foodys", context: "VIT Vellore", lat: 12.97, lng: 79.158 },
    { id: "vit-chennai-main-gate", label: "VIT Chennai Main Gate", context: "Chennai, Tamil Nadu", lat: 12.8406, lng: 80.1534 },

    // Vellore Transport & City
    { id: "vellore-new-bus-stand", label: "New Bus Stand", context: "Vellore", lat: 12.9317, lng: 79.1352 },
    { id: "vellore-old-bus-stand", label: "Vellore Old Bus Stand", context: "Vellore", lat: 12.9205, lng: 79.132 },
    { id: "chittoor-bus-stand", label: "Chittoor Bus Stand", context: "Vellore", lat: 12.9663, lng: 79.1375 },
    { id: "green-circle", label: "Green Circle", context: "Vellore", lat: 12.935, lng: 79.132 },
    { id: "vellore-fort", label: "Vellore Fort", context: "City Center", lat: 12.9205, lng: 79.1282 },
    { id: "cmc-hospital", label: "CMC Hospital", context: "Vellore", lat: 12.925, lng: 79.133 },

    // Chennai
    { id: "chennai-central-mas", label: "Chennai Central Railway Station (MAS)", context: "Chennai, Tamil Nadu", lat: 13.0827, lng: 80.2707 },
    { id: "chennai-egmore-ms", label: "Chennai Egmore Railway Station (MS)", context: "Chennai, Tamil Nadu", lat: 13.0732, lng: 80.2614 },
    { id: "tambaram-railway-station", label: "Tambaram Railway Station", context: "Chennai, Tamil Nadu", lat: 12.9259, lng: 80.1171 },
    { id: "marina-beach", label: "Marina Beach", context: "Chennai, Tamil Nadu", lat: 13.05, lng: 80.2824 },
    { id: "phoenix-marketcity", label: "Phoenix Marketcity", context: "Chennai, Tamil Nadu", lat: 12.9915, lng: 80.2168 },

    // Bengaluru
    { id: "bengaluru-city-sbc", label: "Bengaluru City Railway Station (SBC)", context: "Bengaluru, Karnataka", lat: 12.9768, lng: 77.5713 },
    { id: "majestic-bus-stand", label: "Majestic Bus Stand", context: "Bengaluru, Karnataka", lat: 12.9767, lng: 77.5713 },
    { id: "yesvantpur-junction", label: "Yesvantpur Junction", context: "Bengaluru, Karnataka", lat: 13.0238, lng: 77.5529 },

    // Cities
    { id: "vellore", label: "Vellore", context: "Tamil Nadu", lat: 12.9165, lng: 79.1325 },
    { id: "chennai", label: "Chennai", context: "Tamil Nadu", lat: 13.0827, lng: 80.2707 },
    { id: "bengaluru", label: "Bengaluru", context: "Karnataka", lat: 12.9716, lng: 77.5946 },
    { id: "hyderabad", label: "Hyderabad", context: "Telangana", lat: 17.385, lng: 78.4867 },
    { id: "coimbatore", label: "Coimbatore", context: "Tamil Nadu", lat: 11.0168, lng: 76.9558 },
    { id: "madurai", label: "Madurai", context: "Tamil Nadu", lat: 9.9252, lng: 78.1198 },
    { id: "salem", label: "Salem", context: "Tamil Nadu", lat: 11.6643, lng: 78.146 },
    { id: "tirupati", label: "Tirupati", context: "Andhra Pradesh", lat: 13.6288, lng: 79.4192 },
    { id: "pondicherry", label: "Pondicherry", context: "Puducherry", lat: 11.9416, lng: 79.8083 },
];

export function findLocationByLabel(label: string) {
    const needle = label.trim().toLowerCase();
    return POPULAR_LOCATIONS.find((loc) => loc.label.toLowerCase() === needle) ?? null;
}

// Canonical match for a free-text query against the table above. Used by
// the geocode proxy and the create page before any Nominatim call, because
// Nominatim cannot be trusted with these names: "VIT Main Gate" returns
// zero results there, and "Katpadi Railway Station" returns a different
// station 15 km away. Matching is by whole-word tokens, so "chennai
// airport" finds Chennai International Airport (MAA) and "vit" finds VIT
// University; an exact label match wins, then the fewest extra words,
// so "bengaluru" resolves to the city, not the airport.
export function matchPopularLocation(query: string) {
    const normalise = (s: string) =>
        s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
            // "Bangalore" is the name everyone types; the table uses the
            // official "Bengaluru". Treat them as the same word.
            .replace(/\bbangalore\b/g, 'bengaluru');
    const tokens = (s: string) => normalise(s).split(' ').filter(Boolean);
    const qTokens = tokens(query);
    if (qTokens.length === 0) return null;
    const matches = POPULAR_LOCATIONS.filter((loc) => {
        const labelTokens = tokens(loc.label);
        return qTokens.every((t) => labelTokens.includes(t));
    });
    if (matches.length === 0) return null;
    const qNorm = normalise(query);
    matches.sort((a, b) => {
        const aExact = normalise(a.label) === qNorm ? 0 : 1;
        const bExact = normalise(b.label) === qNorm ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        // Fewest extra words wins ("bengaluru" is the city, not the
        // airport); among equally short labels the fullest name wins,
        // so bare "vit" is VIT University and not VIT TT.
        const aTokens = tokens(a.label).length;
        const bTokens = tokens(b.label).length;
        if (aTokens !== bTokens) return aTokens - bTokens;
        return b.label.length - a.label.length;
    });
    return matches[0];
}
