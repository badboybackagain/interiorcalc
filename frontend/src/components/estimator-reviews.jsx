const initialsFor = name => name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();

export function EstimatorReviews({ reviews }) {
  if (!reviews.items.length) return null;
  const allSamples = reviews.items.every(review => review.sample);
  return <section className="estimator-reviews scroll-reveal" id="reviews" aria-labelledby="estimator-reviews-title">
    <div className="estimator-reviews-header">
      <p className="estimator-eyebrow">{allSamples ? "Sample reviews" : "Reviews"}</p>
      <h2 id="estimator-reviews-title">{reviews.title}</h2>
      {reviews.description && <p>{reviews.description}</p>}
      {allSamples && <p>Fictional examples of how homeowners might use the estimator.</p>}
    </div>
    <div className="estimator-reviews-grid">
      {reviews.items.map(({ name, project, quote, rating, sample }, index) => <figure className="estimator-review scroll-reveal" key={index}>
        <div className="estimator-review-rating" role="img" aria-label={`${sample ? "Sample rating" : "Rating"}: ${rating} out of 5 stars`}>{"★".repeat(rating)}{"☆".repeat(5 - rating)}</div>
        <blockquote><p>“{quote}”</p></blockquote>
        <figcaption>
          <span className="estimator-review-avatar" aria-hidden="true">{initialsFor(name)}</span>
          <div><strong>{name}</strong><span>{project}{sample && !allSamples ? " · Sample review" : ""}</span></div>
        </figcaption>
      </figure>)}
    </div>
  </section>;
}
