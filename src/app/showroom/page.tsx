import Link from "next/link";
import { adminRepository } from "@/lib/admin-repository";
import { ShowroomBooking } from "@/components/commerce/showroom-booking";

export const dynamic = "force-dynamic";

export default async function ShowroomPage({ searchParams }: { searchParams: Promise<{ city?: string | string[] }> }) {
  const cities = adminRepository.getSettings().cities;
  const query = await searchParams;
  const requested = Array.isArray(query.city) ? query.city[0] : query.city;
  const initialCity = requested && cities.includes(requested) ? requested : cities[0] || "";
  return <main><section className="page-top"><div className="shell"><nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link> / Showrooms</nav><p className="brand-headline">Visit a showroom</p><h1>Our showrooms, across India</h1><p className="lede">Try on the details, compare diamonds in the light and find a ring that feels entirely like you.</p></div></section><ShowroomBooking key={initialCity} initialCities={cities} initialCity={initialCity}/></main>;
}