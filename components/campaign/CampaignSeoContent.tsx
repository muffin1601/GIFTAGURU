import Link from "next/link";

const sections = [
  {
    title: "Affordable New Year Corporate Gifts 2027",
    paragraphs: [
      "Planning New Year gifts for clients and employees starts with a clear budget and a useful choice. Giftaguru’s New Year corporate gifts 2027 collection brings selected products and corporate gifting kits together on one page, so you can compare the contents, price and minimum quantity before ordering. Look for something that fits the recipient’s working day: a desk calendar for planning, a diary for meeting notes or a practical stationery combination when available in the current selection.",
      "Affordable corporate gifts in India can serve several purposes, from welcoming a new team to thanking regular clients or preparing for a business event. Choose the kit for the occasion, rather than price alone. The product photographs and contents list help you understand the presentation, while Quick View lets you review the available images and order calculation without losing your place in the offers.",
    ],
  },
  {
    title: "Premium Corporate Gifts Starting at ₹99",
    paragraphs: [
      "If you are comparing New Year gifts under ₹100 or corporate gifts under ₹100, the ₹99 tier offers a simple starting point for bulk planning. Its minimum order is 20 pieces, giving a product value of ₹1,980 before additional charges. For corporate gifts under ₹150, the ₹149 tier starts at 10 pieces and ₹1,490. For corporate gifts under ₹200, the ₹199 tier starts at 10 pieces and ₹1,990. These are per-kit promotional prices for the listed selection, not prices for every item in the wider catalogue.",
      "Allow for GST, delivery and any selected customization when comparing your complete budget. A verified original price, discount percentage and saving appear only when the kit has an original price recorded. If no comparison price is shown, use the selling price and exact contents to evaluate the offer. This makes it easier to compare budget-friendly employee gifts on a consistent basis.",
    ],
  },
  {
    title: "New Year Gifting Kits for Employees and Clients",
    paragraphs: [
      "New Year gift combos make it easier to choose related items together. For employee New Year gifts, think about everyday use, desk space and whether everyone should receive the same combination. For clients, consider how the gift will be presented and whether the recipient will use each item. Each card lists the included items; open Quick View for quantities, further photographs and any available specifications. The contents of the chosen kit, rather than a general category description, determine what you are ordering.",
      "New Year diary and calendar gifts can suit teams that plan meetings, track appointments or prefer handwritten notes. Availability depends on the kits published in the current offer cycle. Browse the mixed grid to compare these with other promotional gifting products rather than assuming that every combination includes stationery. Recently viewed kits help you return to a shortlisted option as you explore.",
    ],
  },
  {
    title: "Customized Corporate Gifts with Company Branding",
    paragraphs: [
      "Corporate gifts with company logo can connect a useful item with your business identity. Branding is available on eligible products; check the card and Quick View before ordering. Where a branding charge is listed, select the option to include it in the calculation. For customized corporate gifts requiring a different artwork treatment, placement or combination, send an enquiry so the team can confirm feasibility and quote the work.",
      "Prepare a clear logo file and tell us your preferred placement, quantity and delivery date. Request confirmation of the branding method and any artwork approval needed before production. Different materials and designs can support different options, so do not assume that the same finish is possible on every kit. If you need individual names as well as a company logo, include that requirement in your quotation request.",
    ],
  },
  {
    title: "Bulk New Year Gifts for Businesses Across India",
    paragraphs: [
      "To order bulk corporate gifts, select a kit, set a quantity at or above its minimum and review the order value. Add it to your cart to continue comparing offers, or choose Buy Now to proceed to checkout. The cart recalculates campaign pricing against the current offer cycle. The countdown identifies the current promotional window; recurring cycles can renew automatically, with the selection controlled by the campaign settings.",
      "For larger bulk New Year gifts orders, multiple destinations or a specific gifting deadline, request a quotation before paying. Share the kit name, quantity, delivery city and PIN code, required date and branding details. The team can then confirm the available stock, delivery arrangements and final charges. Delivery timing depends on the order and destination; the store’s current shipping guidance and the total at checkout should inform your decision.",
    ],
  },
  {
    title: "Why Choose Giftaguru for New Year Gifting?",
    paragraphs: [
      "Giftaguru brings New Year gifting offers, itemized kit contents and bulk quotation assistance into the same shopping experience. You can compare real product images, review available branding options, calculate quantities and use the existing Razorpay checkout. WhatsApp and the enquiry form offer another way to discuss requirements when a standard kit needs clarification. Keeping the product details and complete order value visible helps your business make a considered purchase.",
      "Before placing an order, check the contents, minimum quantity, branding selection and delivery requirements together. If you are choosing between employee appreciation gifts and client thank-you gifts, shortlist options by practical use and presentation as well as budget. The questions below explain the pricing and ordering process so you can plan your New Year 2027 gifting with fewer unknowns.",
    ],
  },
];

export default function CampaignSeoContent() {
  return (
    <section aria-label="New Year corporate gifting guide" className="border-t border-line bg-ivory py-10">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
          {sections.map((section) => (
            <div key={section.title}>
              <h2 className="font-display text-2xl text-pine-950">{section.title}</h2>
              {section.paragraphs.map((paragraph) => <p key={paragraph.slice(0, 30)} className="mt-3 text-sm leading-7 text-ink-700">{paragraph}</p>)}
            </div>
          ))}
        </div>
        <p className="mt-6 text-sm text-pine-800">Explore more <Link href="/gifting/employee-appreciation" className="underline">employee appreciation gifts</Link>, <Link href="/gifting/client-appreciation" className="underline">client gifting ideas</Link> or the <Link href="/shop" className="underline">full gift collection</Link>.</p>
      </div>
    </section>
  );
}
