import { EditorialPage, editorialStories } from "@/components/marketing/editorial-page";
import { metadataForPath } from "@/lib/seo";
export function generateMetadata() { return metadataForPath("/our-makers", "Our makers", editorialStories.makers.intro); }
export default function MakersPage() { return <EditorialPage story="makers"/>; }
