import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Search, Trash2, Undo2 } from "lucide-react";
import { shopCategories } from "@jain-jewellers/shared";
import { api, errorMessage } from "../lib/api";
import type { Showroom } from "../pages/App";
import { Empty } from "./Storefront";

type Design = { id: string; alt: string; thumb: string; full: string; color: string; photographer: string; photographerUrl: string; photoUrl: string };

/** Unsplash asks for one link back to Unsplash itself, tagged with the app's name. */
const UNSPLASH = "https://unsplash.com/?utm_source=jain_jewellers&utm_medium=referral";

/** A shop number like 7000915454 becomes 917000915454, the form WhatsApp links need. */
function whatsAppNumber(showrooms: Showroom[]) {
  const digits = (showrooms.find((item) => item.phone)?.phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 11 ? digits : "";
}

/** Photos of gold designs from Unsplash, to show customers ideas the shop can make to order. */
export function Designs({ isAdmin, onNotice, showrooms }: { isAdmin: boolean; onNotice: (text: string, problem?: boolean) => void; showrooms: Showroom[] }) {
  const [category, setCategory] = useState<string>(shopCategories[0]);
  // The words being searched. Empty means the chosen type of piece is shown.
  const [search, setSearch] = useState("");
  const [typed, setTyped] = useState("");
  const [designs, setDesigns] = useState<Design[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Design | null>(null);
  const [tries, setTries] = useState(0);
  // How many photos the chosen type of piece has kept, and whether more are still being collected.
  const [kept, setKept] = useState<{ count: number; collecting: boolean } | null>(null);
  const [discarded, setDiscarded] = useState<Design | null>(null);
  const shownRef = useRef<Design[]>([]);
  const phone = whatsAppNumber(showrooms);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api<{ items: Design[]; more: boolean; kept?: number; collecting?: boolean }>(`/designs?${search ? `search=${encodeURIComponent(search)}` : `category=${encodeURIComponent(category)}`}&page=${page}`)
      .then((data) => {
        if (cancelled) return;
        // The same photo can come back on two pages.
        const list = page === 1 ? [] : shownRef.current;
        const seen = new Set(list.map((item) => item.id));
        const fresh = data.items.filter((item) => !seen.has(item.id));
        shownRef.current = [...list, ...fresh];
        setDesigns(shownRef.current);
        setMore(data.more);
        setKept(typeof data.kept === "number" ? { count: data.kept, collecting: Boolean(data.collecting) } : null);
        // A page with only photos already shown: fetch the next one instead of showing nothing new.
        if (!fresh.length && data.more && page < 20) setPage(page + 1);
      })
      .catch((loadError) => {
        if (!cancelled) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [category, search, page, tries]);

  function startOver() {
    setKept(null);
    setDiscarded(null);
    shownRef.current = [];
    setDesigns([]);
    setPage(1);
  }

  function choose(name: string) {
    if (name === category && !search) return;
    startOver();
    setSearch("");
    setTyped("");
    setCategory(name);
  }

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const words = typed.trim().replace(/\s+/g, " ");
    if (words.length < 2) {
      onNotice("Type at least 2 letters to search.", true);
      return;
    }
    if (words === search) return;
    startOver();
    setSearch(words);
  }

  function clearSearch() {
    if (!search) {
      setTyped("");
      return;
    }
    startOver();
    setSearch("");
    setTyped("");
  }

  function askLink(design: Design) {
    const text = `Namaste, I like this ${(search || category).toLowerCase()} design: ${design.photoUrl.split("?")[0]} . Can you make something like it? Please tell me the price.`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  }

  async function discard(design: Design) {
    try {
      await api("/designs/hide", { method: "POST", body: { id: design.id } });
      shownRef.current = shownRef.current.filter((item) => item.id !== design.id);
      setDesigns(shownRef.current);
      setKept((current) => (current ? { ...current, count: Math.max(0, current.count - 1) } : current));
      setOpen(null);
      setDiscarded(design);
    } catch (discardError) {
      onNotice(errorMessage(discardError), true);
    }
  }

  async function undoDiscard() {
    if (!discarded) return;
    try {
      await api("/designs/restore", { method: "POST", body: { id: discarded.id } });
      shownRef.current = [discarded, ...shownRef.current];
      setDesigns(shownRef.current);
      setKept((current) => (current ? { ...current, count: current.count + 1 } : current));
      setDiscarded(null);
    } catch (undoError) {
      onNotice(errorMessage(undoError), true);
    }
  }

  return (
    <section className="designs">
      <div className="design-tools">
        <form className="search-box" onSubmit={submitSearch} role="search">
          <Search aria-hidden="true" size={18} />
          <input aria-label="Search designs" enterKeyHint="search" maxLength={40} onChange={(event) => setTyped(event.target.value)} placeholder="Search designs: peacock, temple, kundan" type="search" value={typed} />
        </form>
        <button className="button" onClick={(event) => submitSearch(event)} type="button">Search</button>
        <select aria-label="Type of piece" onChange={(event) => choose(event.target.value)} value={search ? "" : category}>
          {search ? <option value="">Search: {search}</option> : null}
          {shopCategories.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>
      {search ? (
        <p className="design-searching">Showing gold designs for "{search}". <button className="link-button" onClick={clearSearch} type="button">Back to {category}</button></p>
      ) : null}
      <div className="designs-head">
        <p>
          Photos of gold designs from <a href={UNSPLASH} rel="noreferrer" target="_blank">Unsplash</a> photographers. They are not our
          pieces. If you like one, ask us and we will tell you the price to make something like it.
        </p>
      </div>

      {kept && !search ? (
        <p className="design-count">
          {kept.count} {kept.count === 1 ? "design" : "designs"} of {category.toLowerCase()}
          {kept.collecting ? ". More are being added through the day, up to 100." : "."}
        </p>
      ) : null}
      {discarded ? (
        <p className="design-discarded" role="status">
          Photo discarded for every visitor. <button className="link-button" onClick={() => void undoDiscard()} type="button"><Undo2 size={14} /> Undo</button>
        </p>
      ) : null}

      {error && !designs.length ? (
        <Empty title="Designs are not available" action={<button className="button" onClick={() => setTries((count) => count + 1)} type="button">Try again</button>}>
          {error}
        </Empty>
      ) : null}
      {!error && !loading && !designs.length ? (
        <Empty title={kept?.collecting ? "Designs are being collected" : "No designs found"}>
          {search ? "Try other words, or choose a type of piece." : kept?.collecting ? "Please look again in a little while." : "Try another type of piece."}
        </Empty>
      ) : null}

      <ul className="design-grid">
        {designs.map((design) => (
          <li key={design.id}>
            <button className="design-photo" onClick={() => setOpen(design)} style={{ background: design.color }} type="button">
              <img alt={design.alt} loading="lazy" src={design.thumb} />
            </button>
            <p className="design-credit">
              Photo by <a href={design.photographerUrl} rel="noreferrer" target="_blank">{design.photographer}</a> on{" "}
              <a href={UNSPLASH} rel="noreferrer" target="_blank">Unsplash</a>
            </p>
            {phone ? <a className="button design-ask" href={askLink(design)} rel="noreferrer" target="_blank"><MessageCircle size={16} /> Ask about this design</a> : null}
            {isAdmin ? <button className="small-button danger" onClick={() => void discard(design)} title="Remove this photo for every visitor" type="button"><Trash2 size={15} /> Discard</button> : null}
          </li>
        ))}
        {loading ? Array.from({ length: designs.length ? 4 : 8 }, (_, index) => <li className="skeleton design-skeleton" key={`s${index}`} />) : null}
      </ul>

      {more && !loading ? (
        <div className="design-more"><button className="button ghost" onClick={() => setPage((current) => current + 1)} type="button">Show more designs</button></div>
      ) : null}
      {error && designs.length ? <p className="subtext">{error}</p> : null}

      {open ? (
        <div className="design-view" onClick={() => setOpen(null)} role="dialog" aria-modal="true" aria-label={open.alt}>
          <figure onClick={(event) => event.stopPropagation()}>
            <img alt={open.alt} src={open.full} />
            <figcaption>
              <span>Photo by <a href={open.photographerUrl} rel="noreferrer" target="_blank">{open.photographer}</a> on <a href={UNSPLASH} rel="noreferrer" target="_blank">Unsplash</a>. Not our piece.</span>
              {phone ? <a className="button" href={askLink(open)} rel="noreferrer" target="_blank"><MessageCircle size={16} /> Ask about this design</a> : null}
              {isAdmin ? <button className="button ghost" onClick={() => void discard(open)} type="button"><Trash2 size={16} /> Discard</button> : null}
              <button className="button ghost" onClick={() => setOpen(null)} type="button">Close</button>
            </figcaption>
          </figure>
        </div>
      ) : null}
    </section>
  );
}
