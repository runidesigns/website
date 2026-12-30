import {stripeWebhook} from "../../../shared/runi-stripe.mjs";
export const onRequestPost=({request,env})=>stripeWebhook(request,env);