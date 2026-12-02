import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChevronUp } from "lucide-react";
import { scrollToTop } from "@/components/scroll";

export default function ScrollToTopButton() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      // Show button when near bottom (e.g., last 20% of page)
      setShow(window.scrollY + window.innerHeight > document.documentElement.scrollHeight * 0.8);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  if (!show) return null;

  // On phones it sits above the bottom action bar of the song page.
  return (
    <div className="fixed right-4 z-20 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] sm:bottom-8 sm:z-50">
      <Button
        size="icon"
        variant="outline"
        onClick={scrollToTop}
        aria-label="Ir para o topo"
        className="h-12 w-12 rounded-full shadow-md transition-transform duration-300 hover:scale-110 bg-background/80 backdrop-blur-md"
      >
        <ChevronUp size={24} aria-hidden="true" />
      </Button>
    </div>
  );
}
