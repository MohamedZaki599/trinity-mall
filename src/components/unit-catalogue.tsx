import Link from "next/link";

const interests = [
  { activity: "بنوك وخدمات شركات", section: "banks", title: "البنوك والخدمات المؤسسية", body: "شاركنا طبيعة الخدمة والمساحة التقريبية المطلوبة. يُحدّد المخطط المعتمد ومتطلبات النشاط المساحات النهائية." },
  { activity: "تجزئة وعلامة تجارية", section: "retail", title: "العلامات التجارية والمتاجر", body: "عرّفنا بالعلامة التجارية ونوع المتجر والمساحة التقريبية المناسبة لك." },
  { activity: "مطعم أو كافيه", section: "food", title: "المطاعم والكافيهات", body: "اذكر نوع النشاط واحتياجاته والمساحة التقريبية. المساحات النهائية مرتبطة بالمخطط المعتمد ومتطلبات النشاط." },
  { activity: "مكتب إداري", section: "offices", title: "المكاتب الإدارية", body: "أرسل مجال العمل وعدد المستخدمين التقريبي والمساحة التي تود الاستفسار عنها." },
];

function contactHref(intent: "buy" | "rent" | "corporate", activity: string, section: string) {
  const params = new URLSearchParams({ intent, activity, section: `units-${section}` });
  return `/contact?${params.toString()}`;
}

export function UnitCatalogue() {
  return (
    <>
      <section className="catalogue-intro">
        <span className="mini-mark">01</span>
        <div>
          <p className="kicker">مسارات الاهتمام</p>
          <h1>شاركنا بنشاطك واحتياجك.</h1>
          <p>
            المساحات التجارية والإدارية تبدأ من 20 م². المساحات النهائية تعتمد على المخطط المعتمد ومتطلبات كل نشاط.
            لا تمثل هذه الصفحة مخزون وحدات أو توافرًا أو أسعارًا محددة.
          </p>
        </div>
      </section>

      <section className="unit-grid v2 interest-grid" aria-label="مسارات الاهتمام بالأنشطة">
        {interests.map((interest) => (
          <article className="unit-card v2 interest-card" key={interest.section}>
            <div className="unit-card-copy">
              <div className="unit-meta"><span>مسار اهتمام</span></div>
              <h2>{interest.title}</h2>
              <p>{interest.body}</p>
              <div className="interest-actions">
                <Link className="button button-outline" href={contactHref("buy", interest.activity, interest.section)}>شراء</Link>
                <Link className="button button-outline" href={contactHref("rent", interest.activity, interest.section)}>تأجير</Link>
                <Link className="button button-gold" href={contactHref("corporate", interest.activity, interest.section)}>استفسار مؤسسي</Link>
              </div>
            </div>
          </article>
        ))}
      </section>

      <p className="catalogue-note">
        التسليم هيكل مفتوح، وتجهّز كل علامة وحدتها بهويتها. الواجهات الزجاجية مركبة في بعض الأدوار، والزجاج المتبقي موجود بالموقع لاستكمال الأعمال.
      </p>
    </>
  );
}
