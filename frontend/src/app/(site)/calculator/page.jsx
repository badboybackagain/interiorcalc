import { Estimator } from "@/components/estimator";
import { EstimatorReviews } from "@/components/estimator-reviews";
import { getWebsite } from "@/lib/website-server";

export default async function CalculatorPage() {
  const { content } = await getWebsite();
  return <><Estimator content={content} /><EstimatorReviews reviews={content.reviews} /></>;
}
