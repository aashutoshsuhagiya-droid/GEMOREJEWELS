"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CjImage } from "@/components/cj/cj-image";
import { CjButton } from "@/components/cj/cj-button";
import { CjIcon } from "@/components/cj/cj-icon";
import { editorialImages } from "@/components/cj/media";

type BookingForm = { name: string; email: string; city: string; date: string; preferredTime: string };

export function ShowroomBooking({ initialCities, initialCity }: { initialCities: string[]; initialCity: string }) {
  const [sent, setSent] = useState(false);
  const [cities, setCities] = useState(initialCities);
  const [form, setForm] = useState<BookingForm>({ name: "", email: "", city: initialCity, date: "", preferredTime: "11:00" });
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    void fetch("/api/storefront/settings").then(response => response.ok ? response.json() : null).then(data => {
      if (active && Array.isArray(data?.cities) && data.cities.length) { setCities(data.cities); setForm(current => data.cities.includes(current.city) ? current : { ...current, city: data.cities[0] }); }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const update = (field: keyof BookingForm, value: string) => setForm(current => ({ ...current, [field]: value }));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setNotice("");
    try {
      const response = await fetch("/api/storefront/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "We could not request this appointment.");
      setSent(true);
    } catch (error) { setNotice(error instanceof Error ? error.message : "We could not request this appointment."); }
    finally { setSaving(false); }
  }

  return <div className="shell"><div className="city-pills" role="group" aria-label="Choose a showroom city">{cities.map(city => <button type="button" key={city} className={form.city === city ? "active" : ""} aria-pressed={form.city === city} disabled={sent} onClick={() => update("city", city)}>{city}</button>)}</div>
    <div className="showroom-page-grid">
      <section aria-labelledby="showroom-city-title"><div className="showroom-map"><CjImage src={editorialImages.showroom} alt={`Jewelry to explore at your ${form.city} appointment`} sizes="(max-width: 719px) 100vw, 50vw"/></div><div className="showroom-details"><p className="brand-headline">A little time, well spent</p><h2 id="showroom-city-title" className="cj-h2">{form.city || "Your GEMOIRE"} showroom</h2><address><CjIcon name="pin" size={18}/>{form.city ? `${form.city}, India` : "Find your nearest showroom"}<br/>Private viewing by appointment. Your confirmation will include the address and directions.</address><table className="showroom-hours"><caption className="sr-only">Appointment availability</caption><tbody><tr><th scope="row">Showroom visits</th><td>By appointment</td></tr><tr><th scope="row">Preferred day & time</th><td>Choose when you book</td></tr></tbody></table><a className="showroom-callback" href="mailto:hello@gemoirejewels.com?subject=Showroom%20callback"><CjIcon name="phone" size={18}/>Request a call from our team</a><a href="mailto:hello@gemoirejewels.com">hello@gemoirejewels.com</a><CjButton href="#book-appointment">Book an appointment</CjButton></div></section>
      {sent ? <section id="book-appointment" className="cj-confirmation" role="status"><p className="brand-headline">Thank you</p><h2 className="cj-h2">Your appointment is requested</h2><p>We look forward to welcoming you in {form.city}. Our client team will write to {form.email} to confirm your visit on {form.date} at {form.preferredTime}.</p><p>Take your time with every detail. We will take care of the rest.</p></section> : <form id="book-appointment" className="appointment-form" onSubmit={submit}><h2 className="cj-h2">Book an appointment</h2><p>Bring your questions, your ideas and your favourite person.</p><label>Your name<input required autoComplete="name" value={form.name} onChange={event => update("name", event.target.value)}/></label><label>Email address<input required type="email" autoComplete="email" value={form.email} onChange={event => update("email", event.target.value)}/></label><label>Showroom<select required value={form.city} onChange={event => update("city", event.target.value)}><option value="" disabled>Select a city</option>{cities.map(city => <option key={city}>{city}</option>)}</select></label><div className="form-grid"><label>Preferred date<input required type="date" value={form.date} onChange={event => update("date", event.target.value)}/></label><label>Preferred time<input required type="time" value={form.preferredTime} onChange={event => update("preferredTime", event.target.value)}/></label></div>{notice ? <p className="promo-message" role="alert">{notice}</p> : null}<CjButton type="submit" disabled={saving}>{saving ? "Requesting…" : "Book an appointment"}</CjButton></form>}
    </div>
  </div>;
}
