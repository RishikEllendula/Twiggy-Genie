/** Places shown in the city search. `serves` is the delivery city whose kitchens cover the place (null = not served yet). */
export interface Place { name: string; serves: string | null; state?: string }

const area = (serves: string, names: string[]): Place[] => names.map((name) => ({ name, serves }));

export const PLACES: Place[] = [
  { name: "Bengaluru", serves: "Bengaluru", state: "Karnataka" },
  { name: "Mumbai", serves: "Mumbai", state: "Maharashtra" },
  { name: "Delhi", serves: "Delhi", state: "NCR" },
  { name: "Hyderabad", serves: "Hyderabad", state: "Telangana" },
  { name: "Chennai", serves: "Chennai", state: "Tamil Nadu" },
  { name: "Pune", serves: "Pune", state: "Maharashtra" },
  ...area("Bengaluru", ["Koramangala", "Indiranagar", "HSR Layout", "Whitefield", "Electronic City", "Marathahalli", "Jayanagar", "Hebbal", "Yelahanka", "Bannerghatta Road", "Hosur"]),
  ...area("Mumbai", ["Andheri", "Bandra", "Powai", "Borivali", "Dadar", "Navi Mumbai", "Thane", "Kalyan", "Vasai-Virar", "Mulund"]),
  ...area("Delhi", ["Gurugram", "Noida", "Greater Noida", "Ghaziabad", "Faridabad", "Dwarka", "Rohini", "Saket", "Connaught Place"]),
  ...area("Hyderabad", ["Secunderabad", "Gachibowli", "HITEC City", "Banjara Hills", "Madhapur", "Kukatpally", "Uppal"]),
  ...area("Chennai", ["T. Nagar", "Adyar", "Velachery", "Anna Nagar", "OMR", "Tambaram", "Porur"]),
  ...area("Pune", ["Pimpri-Chinchwad", "Hinjewadi", "Kothrud", "Viman Nagar", "Koregaon Park", "Baner", "Hadapsar", "Wakad"]),
  ...["Kolkata", "Ahmedabad", "Jaipur", "Lucknow", "Chandigarh", "Kochi", "Indore", "Surat", "Nagpur", "Bhopal", "Visakhapatnam", "Coimbatore", "Goa", "Patna", "Mysuru", "Vijayawada", "Thiruvananthapuram", "Bhubaneswar", "Guwahati", "Ranchi"].map((name) => ({ name, serves: null })),
];

export function searchPlaces(q: string, limit = 12): Place[] {
  const k = q.trim().toLowerCase();
  if (!k) return PLACES.slice(0, limit);
  const score = (p: Place) => {
    const n = p.name.toLowerCase();
    return n === k ? 0 : n.startsWith(k) ? 1 : n.split(/[\s-]/).some((w) => w.startsWith(k)) ? 2 : n.includes(k) ? 3 : (p.serves ?? "").toLowerCase().startsWith(k) ? 4 : 9;
  };
  return PLACES.map((p) => [score(p), p] as const).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, p]) => p);
}
