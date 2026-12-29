import type { Metadata } from "next";
import { LegalPage } from "../../../components/LegalPage";

export const metadata: Metadata = {
  title: "Uncia acceptable use",
};

export default function UnciaUsePage() {
  return (
    <LegalPage
      title="Uncia acceptable use"
      back={{ href: "/uncia", label: "Back to Uncia" }}
      sections={[
        {
          heading: "Your responsibility",
          paragraphs: [
            "Uncia lets you choose which open-weight model you run. It does not change the law that applies to you. You are responsible for the model you choose, what you ask it and what you do with the answers.",
          ],
        },
        {
          heading: "What is prohibited",
          list: [
            "Creating or sharing illegal content.",
            "Any content that sexualises minors.",
            "Attacks on systems, networks or accounts, including making malware or breaking into something you do not own or have permission to test.",
          ],
        },
        {
          heading: "Vendor terms",
          paragraphs: [
            "The machine belongs to a GPU vendor. The vendor's own terms apply to every rental, and misuse can end your rental or your access to that vendor.",
          ],
        },
        {
          heading: "Model licences",
          paragraphs: [
            "Every model has its own licence. Uncia shows the licence named on the model card, but reading and following it is up to you.",
          ],
        },
        {
          heading: "What we can see",
          paragraphs: [
            "Siliqua does not receive your prompts or the answers, so we do not review them. The Siliqua terms also apply.",
          ],
        },
        {
          heading: "Contact",
          paragraphs: ["Reach us on X at @SiliquaCompute."],
        },
      ]}
    />
  );
}
