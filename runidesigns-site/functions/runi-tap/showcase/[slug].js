import {serveProfile} from "../../../shared/runi-public-profile.mjs";
export const onRequestGet=context=>context.params.slug==="runi-designs"?context.next():serveProfile(context,true);