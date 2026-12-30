import { PAY_AS_YOU_GO } from '@gtp/shared';
import type Stripe from 'stripe';
import { STRIPE_LIST_MAX, UNPAID_INVOICE_STATUSES } from '@/constants';
import { Logger, messageFrom } from '@/functions/utils';
import { stripe } from './stripe';

export const isPaygInvoice = (invoice: Stripe.Invoice): boolean =>
  invoice.parent?.subscription_details?.metadata?.kind === PAY_AS_YOU_GO;

const chargeInvoice = async (invoiceId: string): Promise<boolean> => {
  try {
    const invoice = await stripe.invoices.retrieve(invoiceId);
    const due = invoice.status === 'draft' ? await stripe.invoices.finalizeInvoice(invoiceId) : invoice;
    if (due.status === 'paid') return true;
    return (await stripe.invoices.pay(invoiceId)).status === 'paid';
  } catch (error) {
    Logger.warn(`Charging invoice ${invoiceId} failed: ${messageFrom(error, 'unknown error')}`);
    return false;
  }
};

export const chargePaygDraft = async (invoice: Stripe.Invoice): Promise<void> => {
  if (invoice.id && invoice.status === 'draft' && isPaygInvoice(invoice)) await chargeInvoice(invoice.id);
};

export const chargeDraftsOf = async (subscriptionId: string): Promise<void> => {
  const { data } = await stripe.invoices.list({ subscription: subscriptionId, status: 'draft' });
  await Promise.all(data.map(chargePaygDraft));
};

export const unpaidPaygBill = async (customerId: string): Promise<Stripe.Invoice | null> => {
  const lists = await Promise.all(
    UNPAID_INVOICE_STATUSES.map((status) =>
      stripe.invoices.list({ customer: customerId, status, limit: STRIPE_LIST_MAX }),
    ),
  );
  const unpaid = lists.flatMap(({ data }) => data).filter(isPaygInvoice);
  const charged = await Promise.all(unpaid.map(({ id }) => (id ? chargeInvoice(id) : false)));
  const left = unpaid.find((_, index) => !charged[index]);
  return left?.id ? stripe.invoices.retrieve(left.id) : null;
};
