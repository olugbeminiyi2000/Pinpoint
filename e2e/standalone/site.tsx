import { useState } from "react";
import { createRoot } from "react-dom/client";

function Site() {
  const [page, setPage] = useState(location.pathname);
  const [added, setAdded] = useState(false);
  return <main>
    <nav><a href="/spa/products" onClick={(event) => { event.preventDefault(); history.pushState({}, "", "/spa/products"); setPage("/spa/products"); }}>Products</a></nav>
    <h1>{page.endsWith("products") ? "Products" : "Shop dashboard"}</h1>
    <button onClick={() => setAdded(true)}>Add a product</button>
    {added && <section><h2>New product</h2><button>Review this product</button></section>}
  </main>;
}
createRoot(document.getElementById("app")!).render(<Site />);
