import {serveProfile} from "../../../shared/runi-public-profile.mjs";
export const onRequestGet=context=>serveProfile(context,true);