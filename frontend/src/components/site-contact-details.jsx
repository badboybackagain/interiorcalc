import { EstimatorIcon } from "@/components/estimator-icon";

export function SiteContactDetails({ contact }) {
  const { phone, email, address, mapUrl } = contact;
  return <div className="site-contact-details">
    {phone && <a href={`tel:${phone.replace(/[ ()-]/g, "")}`}><EstimatorIcon name="phone" size={16} /><span>{phone}</span></a>}
    {email && <a href={`mailto:${encodeURIComponent(email).replace("%40", "@")}`}><EstimatorIcon name="mail" size={16} /><span>{email}</span></a>}
    {address && <address><EstimatorIcon name="pin" size={16} /><span>{address}</span></address>}
    {mapUrl && <a className="site-contact-directions" href={mapUrl}><span>Get directions</span><EstimatorIcon name="right" size={15} /></a>}
    {!phone && !email && !address && !mapUrl && <p>Contact details are currently unavailable.</p>}
  </div>;
}
