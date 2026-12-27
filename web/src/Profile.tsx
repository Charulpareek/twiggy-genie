export const emptyProfile = { city: "Bengaluru", address: "", diet: "veg", allergens: [] as string[], other: "", budget: 500 };
export type ProfileForm = typeof emptyProfile;

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
export const DIETS: Record<string, string> = { veg: "Veg", jain: "Jain", eggetarian: "Veg + egg", nonveg: "Non-veg" };
export const ALLERGENS: Record<string, string> = {
  peanut: "Peanut", tree_nut: "Tree nuts", dairy: "Dairy", gluten: "Gluten", soy: "Soy", egg: "Egg", shellfish: "Shellfish", fish: "Fish",
};
export const allergenName = (a: string) => (ALLERGENS[a] ?? a).toLowerCase();

export const toPayload = ({ other, ...p }: ProfileForm) => ({
  ...p, allergens: [...p.allergens, ...other.split(",").map((a) => a.trim()).filter(Boolean)],
});
export const fromApi = (p: any): ProfileForm => ({
  city: p.city, address: p.address, diet: p.diet, budget: p.budget,
  allergens: p.allergens.filter((a: string) => a in ALLERGENS), other: p.allergens.filter((a: string) => !(a in ALLERGENS)).join(", "),
});

export function ProfileFields({ value, onChange }: { value: ProfileForm; onChange: (p: ProfileForm) => void }) {
  const set = (patch: Partial<ProfileForm>) => onChange({ ...value, ...patch });
  return (
    <>
      <fieldset>
        <legend>What do you eat?</legend>
        <div className="picks">
          {Object.entries(DIETS).map(([id, label]) => (
            <label key={id}><input type="radio" name="diet" checked={value.diet === id} onChange={() => set({ diet: id })} /><span>{label}</span></label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Allergies</legend>
        <div className="picks">
          {Object.entries(ALLERGENS).map(([id, label]) => (
            <label key={id} className="avoid">
              <input type="checkbox" checked={value.allergens.includes(id)}
                onChange={(e) => set({ allergens: e.target.checked ? [...value.allergens, id] : value.allergens.filter((a) => a !== id) })} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">Other allergies<input placeholder="sesame, mustard" value={value.other} onChange={(e) => set({ other: e.target.value })} /></label>
      <div className="pair">
        <label className="field">City
          <select value={value.city} onChange={(e) => set({ city: e.target.value })}>{CITIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
        <label className="field">Usual budget (₹)<input type="number" min={1} max={100000} required value={value.budget || ""} onChange={(e) => set({ budget: Number(e.target.value) })} /></label>
      </div>
      <label className="field">Delivery address<input autoComplete="street-address" maxLength={300} value={value.address} onChange={(e) => set({ address: e.target.value })} /></label>
    </>
  );
}
