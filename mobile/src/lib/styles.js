import { StyleSheet } from "react-native";
import { ROSE, SH } from "./constants";

const S = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#FFF9F5",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    borderWidth: 0.5,
    borderColor: "#EDE7E3",
  },
  cardTitle: {
    color: "#29272B",
    fontSize: 16,
    fontWeight: "700",
  },
  heading: {
    color: "#29272B",
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  input: {
    backgroundColor: "#FFF0E8",
    borderRadius: 12,
    padding: 14,
    color: "#29272B",
    fontSize: 15,
    borderWidth: 1.5,
    borderColor: "#EDE7E3",
    minHeight: 50,
  },
  inputFocused: {
    borderColor: ROSE,
    backgroundColor: "rgba(255,107,53,0.05)",
  },
  primaryBtn: {
    backgroundColor: ROSE,
    borderRadius: 12,
    padding: 16,
    alignItems: "center",
  },
  primaryBtnTxt: {
    color: "#29272B",
    fontWeight: "800",
    fontSize: 16,
  },
  secondaryBtn: {
    backgroundColor: "#FFF0E8",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#EDE7E3",
  },
  secondaryBtnTxt: {
    color: "#777278",
    fontWeight: "600",
    fontSize: 15,
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: SH * 0.88,
  },
  nutritionCard: {
    backgroundColor: "#FFF0E8",
    borderRadius: 12,
    padding: 16,
    marginTop: 12,
    borderWidth: 1,
    borderColor: "rgba(255,107,53,0.25)",
  },
  bubble: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
});

export default S;
