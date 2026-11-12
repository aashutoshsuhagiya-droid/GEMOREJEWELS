import { EditorialPage, editorialStories } from "@/components/marketing/editorial-page";
import { metadataForPath } from "@/lib/seo";
export function generateMetadata() { return metadataForPath("/our-promise", "Our promise", editorialStories.promise.intro); }
export default function PromisePage() { return <EditorialPage story="promise"/>; }
