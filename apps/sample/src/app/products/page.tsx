import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { AddProductDialog } from "@/products/components/add-product-dialog";
import { HelpPopover } from "@/products/components/help-popover";
import { ProductsList } from "@/products/components/products-list";

export const metadata: Metadata = { title: "Products" };

export default function ProductsPage() {
  return (
    <>
      <PageHeader title="Products" line="What the shop sells, and how many are left." actions={<><HelpPopover /><AddProductDialog /></>} />
      <ProductsList />
    </>
  );
}
