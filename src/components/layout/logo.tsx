import Link from "next/link";

export function Logo() {
  return <Link className="logo" href="/"><span className="logo-main">GEMOIRE</span><span className="logo-sub">JEWELS LLP</span><span className="sr-only"> home</span></Link>;
}
