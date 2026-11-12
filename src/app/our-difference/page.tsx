import { EditorialPage, editorialStories } from "@/components/marketing/editorial-page";
import { metadataForPath } from "@/lib/seo";
export function generateMetadata() { return metadataForPath("/our-difference", "The GEMOIRE difference", editorialStories.difference.intro); }
export default function DifferencePage() { return <EditorialPage story="difference"/>; }
