import { Helmet } from "react-helmet-async";
import { PageLayout, PageHero } from "@/components/layout/PageLayout";
import { Phone, MapPin, Clock, Shield, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { useState } from "react";
import { toast } from "sonner";
import { submitLead, SMS_CONSENT_TEXT } from "@/lib/leadSubmit";

/**
 * /schedule: the booking link used in Select Source Water text messages.
 *
 * It must resolve (not 404) because the Twilio A2P campaign samples link here.
 * It reuses the proven lead pipeline (submitLead) and sends form
 * "free_water_test", the value the GHL webhook already handles, so no lead is
 * dropped by an unknown form value. The visit type and the page are written
 * into the message so the office can tell these apart.
 */
const visitTypes = [
  { value: "water_test", label: "Complimentary in-home water test" },
  { value: "service", label: "Service or repair on my water system" },
  { value: "other", label: "Something else" },
] as const;

type VisitType = (typeof visitTypes)[number]["value"];

const emptyForm = {
  name: "",
  phone: "",
  email: "",
  address: "",
  visitType: "water_test" as VisitType,
  message: "",
  smsConsent: false,
};

const Schedule = () => {
  const [formData, setFormData] = useState(emptyForm);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    const [firstName, ...rest] = formData.name.trim().split(/\s+/);
    const visitLabel = visitTypes.find((v) => v.value === formData.visitType)?.label ?? "";
    const note = formData.message.trim();
    const result = await submitLead({
      first_name: firstName || formData.name.trim(),
      last_name: rest.join(" "),
      email: formData.email,
      phone: formData.phone,
      address: formData.address,
      message: `[Booked from /schedule] Visit type: ${visitLabel}${note ? `\n${note}` : ""}`,
      form: "free_water_test",
      sms_consent: formData.smsConsent,
    });

    if (result.ok) {
      toast.success("Thank you! Our office will call or text you to confirm a time.");
      setFormData(emptyForm);
    } else {
      // Never tell someone we received their request when we did not.
      toast.error("Sorry, we couldn't submit that. Please call us at (833) 422-7765 and we'll get you scheduled.");
    }
    setSubmitting(false);
  };

  return (
    <PageLayout>
      <Helmet>
        <title>Schedule a Visit | Select Source Water</title>
        <meta
          name="description"
          content="Schedule a complimentary in-home water test or a service visit with Select Source Water. Request a time online or call (833) 422-7765."
        />
        <link rel="canonical" href="https://selectsourcewater.com/schedule/" />
      </Helmet>

      <PageHero
        badge="Book a Visit"
        title="Schedule Your"
        subtitle="Appointment"
        description="Request a complimentary in-home water test or a service visit. Tell us a little about your home and our office will reach out to confirm a time."
      />

      <section className="py-16 md:py-24 bg-background">
        <div className="container">
          <div className="grid lg:grid-cols-2 gap-12 max-w-6xl mx-auto">
            <div>
              <h2 className="text-2xl md:text-3xl font-serif text-foreground mb-2">Request a Time</h2>
              <p className="text-muted-foreground mb-6">Fill out the form and we'll contact you to set your appointment.</p>

              <form onSubmit={handleSubmit} className="space-y-4" data-testid="schedule-form">
                <Input
                  placeholder="Full Name *"
                  aria-label="Full name"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
                <div className="grid sm:grid-cols-2 gap-4">
                  <Input
                    placeholder="Phone Number *"
                    aria-label="Phone number"
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                  <Input
                    placeholder="Email"
                    aria-label="Email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
                <Input
                  placeholder="Home Address (City, CA) *"
                  aria-label="Home address"
                  required
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                />
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-foreground mb-1">What would you like to schedule?</legend>
                  {visitTypes.map((v) => (
                    <label key={v.value} className="flex items-center gap-3 text-sm text-foreground cursor-pointer">
                      <input
                        type="radio"
                        name="visitType"
                        value={v.value}
                        checked={formData.visitType === v.value}
                        onChange={() => setFormData({ ...formData, visitType: v.value })}
                        className="h-4 w-4 accent-primary"
                      />
                      {v.label}
                    </label>
                  ))}
                </fieldset>
                <Textarea
                  placeholder="Anything we should know? (best days and times, water issues, etc.)"
                  aria-label="Notes"
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  rows={3}
                />
                <div className="flex items-start gap-3 rounded-lg bg-muted/40 p-3">
                  <Checkbox
                    id="smsConsent"
                    checked={formData.smsConsent}
                    onCheckedChange={(checked) => setFormData({ ...formData, smsConsent: checked === true })}
                    className="mt-0.5"
                  />
                  <label htmlFor="smsConsent" className="text-xs leading-relaxed text-muted-foreground cursor-pointer">
                    {SMS_CONSENT_TEXT}{" "}
                    See our{" "}
                    <a href="/privacy-policy.html" className="underline hover:text-primary">Privacy Policy</a>{" "}and{" "}
                    <a href="/sms-terms.html" className="underline hover:text-primary">SMS Terms</a>.
                  </label>
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  {submitting ? "Submitting..." : "Request My Appointment"}
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Button>
              </form>

              <div className="mt-6 flex items-center gap-3 text-muted-foreground text-sm">
                <Shield className="w-4 h-4 text-primary flex-shrink-0" />
                <span>We do not sell or share your information. See our Privacy Policy.</span>
              </div>
            </div>

            <div className="space-y-8">
              <div className="bg-primary/5 rounded-2xl p-6 space-y-4">
                <h3 className="text-lg font-semibold text-foreground">Prefer to Call?</h3>
                <a href="tel:+18334227765" className="flex items-center gap-3 text-primary font-semibold text-lg hover:underline">
                  <Phone className="w-5 h-5" />
                  (833) 422-7765
                </a>
                <div className="flex items-start gap-3 text-muted-foreground text-sm">
                  <MapPin className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>790 Beaumont Ave Ste 124, Beaumont, CA 92223</span>
                </div>
                <div className="flex items-start gap-3 text-muted-foreground text-sm">
                  <Clock className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <span>Mon–Sat 8am–6pm</span>
                </div>
              </div>

              <div className="bg-muted/50 rounded-2xl p-6 space-y-2">
                <h3 className="font-semibold text-foreground">Text messages</h3>
                <p className="text-muted-foreground text-sm">
                  If you got a text from us with this link, you can reply STOP at any time to stop messages, or HELP for help.
                  Message and data rates may apply.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </PageLayout>
  );
};

export default Schedule;
