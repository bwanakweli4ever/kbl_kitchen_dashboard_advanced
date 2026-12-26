// A customer is identified by a phone number (WhatsApp), or by an email address when they signed up
// in the app with email. Reducing an email to its digits turned "ann4@example.com" into "+4".

const compact = (value?: string | null) => (value || "").replace(/^whatsapp:/, "").replace(/[\s().-]/g, "")

export function isPhoneNumber(value?: string | null) {
  return /^\+?\d{9,15}$/.test(compact(value))
}

/** The same customer always gives the same key, with or without "+" or spaces. */
export function contactKey(value?: string | null) {
  return isPhoneNumber(value) ? compact(value).replace("+", "") : (value || "").trim().toLowerCase()
}

type Contact = {
  wa_id?: string | null
  customer_phone_number?: string | null
  contact_phone?: string | null
  customer_email?: string | null
}

/** The number to call, as +2507..., or "" when the customer never gave one. */
export function phoneOf(customer: Contact) {
  const found = [customer.customer_phone_number, customer.contact_phone, customer.wa_id].find((value) => isPhoneNumber(value))
  return found ? `+${contactKey(found)}` : ""
}

export function emailOf(customer: Contact) {
  return customer.customer_email || (customer.wa_id?.includes("@") ? customer.wa_id : "")
}

/** Pickup point in the text copied for the delivery person. */
export const SHOP_LOCATION = "KG 17 Ave, Remera, opposite BK Arena"
export const NO_PHONE_FOR_RIDER = "No number yet, ask KBL Bites"
