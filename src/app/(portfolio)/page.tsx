import { Navbar } from "@/components/Navbar";
import { Hero } from "@/components/Hero";
import { LiveApps } from "@/components/LiveApps";
import { Results } from "@/components/Results";
import { FeaturedProjects } from "@/components/FeaturedProjects";
import { About } from "@/components/About";
import { ExperienceTimeline } from "@/components/ExperienceTimeline";
import { Skills } from "@/components/Skills";
import { Contact } from "@/components/Contact";
import { Footer } from "@/components/Footer";

export default function Home() {
  return (
    <>
      <Navbar />
      <main>
        <Hero />
        <LiveApps />
        <Results />
        <FeaturedProjects />
        <About />
        <ExperienceTimeline />
        <Skills />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
